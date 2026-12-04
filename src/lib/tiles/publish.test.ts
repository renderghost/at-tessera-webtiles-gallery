import { readFileSync } from 'node:fs';
import { encode } from '@atcute/cbor';
import { CODEC_DCBOR, CODEC_RAW, create, createSync, toString as cidToString } from '@atcute/cid';
import type { Masl } from '@dasl/tile-lexicon';
import { describe, expect, it } from 'vitest';
import { RepoError, type RecordOf, type RepoWriter } from '#lib/at/repo.js';
import { findExistingTile, publishTile, type PublishProgress } from './publish';
import { parseTileFile } from './tilefile';

const hello = () => parseTileFile(new Uint8Array(readFileSync('tests/fixtures/hello.tile')));
const rawCid = (bytes: Uint8Array) => cidToString(createSync(CODEC_RAW, bytes));
const NOW = '2026-12-04T12:00:00.000Z';
// Real CIDs: a record's cid is written as a CID link, so it must be one.
const drisl = (label: string) => cidToString(createSync(CODEC_DCBOR, encode({ label })));
const OLD = drisl('old'), A = drisl('a'), B = drisl('b');

interface Put {
	collection: string;
	rkey: string;
	value: { $type: string; cid: string; tile: Masl; createdAt: string };
}

function fakeRepo(opts: { failOn?: string; lie?: boolean; records?: RecordOf<unknown>[] } = {}) {
	const log: string[] = [];
	const puts: Put[] = [];
	const repo: RepoWriter = {
		did: 'did:plc:alice',
		getRecord: async () => null,
		listAll: async <T>() => (opts.records ?? []) as RecordOf<T>[],
		applyWrites: async () => {},
		async putRecord(collection, rkey, value) {
			log.push(`put ${rkey}`);
			puts.push({ collection, rkey, value: value as Put['value'] });
			return { uri: `at://did:plc:alice/${collection}/${rkey}`, cid: 'bafyreirecord' };
		},
		async uploadBlob(bytes) {
			const cid = rawCid(bytes);
			log.push(`upload ${cid}`);
			if (cid === opts.failOn) throw new RepoError('invalid', 'uploadBlob: BlobTooLarge');
			// A PDS sniffs the type itself; a lying one answers with someone else's bytes.
			return { $type: 'blob', ref: { $link: opts.lie ? rawCid(new Uint8Array([1])) : cid }, mimeType: 'text/plain', size: bytes.length };
		}
	};
	return { repo, log, puts };
}

describe('publishTile', () => {
	it('uploads each distinct file once, then writes one record', async () => {
		const tile = hello();
		const { repo, log, puts } = fakeRepo();
		const progress: PublishProgress[] = [];
		const out = await publishTile(repo, tile, { rkey: '3newtile00001', now: NOW, onProgress: (p) => progress.push(p) });

		const distinct = [...new Set([...tile.resources.values()].map((r) => r.cid))];
		expect(distinct).toHaveLength(3);
		expect(log).toEqual([...distinct.map((c) => `upload ${c}`), 'put 3newtile00001']);
		expect(log[0]).toBe(`upload ${tile.resources.get('/')!.cid}`);
		expect(progress.at(-1)).toEqual({ done: 3, total: 3, path: expect.any(String) });
		expect(out.uri).toBe('at://did:plc:alice/ing.dasl.masl/3newtile00001');

		expect(puts).toHaveLength(1);
		const { collection, value } = puts[0];
		expect(collection).toBe('ing.dasl.masl');
		expect(value.$type).toBe('ing.dasl.masl');
		expect(value.createdAt).toBe(NOW);
		expect(value.tile.name).toBe('Hello');
		expect(value.tile).not.toHaveProperty('prev');
		// Each src is the PDS's own reference to the uploaded bytes; headers stay as the file had them.
		expect(value.tile.resources['/']).toEqual({
			'content-type': 'text/html',
			src: { $type: 'blob', ref: { $link: tile.resources.get('/')!.cid }, mimeType: 'text/plain', size: tile.resources.get('/')!.bytes.length }
		});
		expect(value.tile.resources['/theme.css'].src).toEqual(value.tile.resources['/style.css'].src);
	});

	it('the record’s cid is the DRISL CID of its tile', async () => {
		const { repo, puts } = fakeRepo();
		const out = await publishTile(repo, hello(), { rkey: '3newtile00001', now: NOW });
		const expected = cidToString(await create(CODEC_DCBOR, encode(puts[0].value.tile)));
		expect(puts[0].value.cid).toBe(expected);
		expect(out.cid).toBe(expected);
	});

	it('a failed upload writes no record', async () => {
		const tile = hello();
		const { repo, puts } = fakeRepo({ failOn: tile.resources.get('/style.css')!.cid });
		await expect(publishTile(repo, tile, { rkey: '3newtile00001', now: NOW })).rejects.toThrow(/BlobTooLarge/);
		expect(puts).toHaveLength(0);
	});

	it('an upload the PDS stored as other bytes writes no record', async () => {
		const { repo, puts } = fakeRepo({ lie: true });
		await expect(publishTile(repo, hello(), { rkey: '3newtile00001', now: NOW })).rejects.toThrow(/does not match/);
		expect(puts).toHaveLength(0);
	});

	it('updating keeps the record key and sets prev', async () => {
		const { repo, puts } = fakeRepo();
		await publishTile(repo, hello(), { rkey: '3oldtile00001', prev: OLD, now: NOW });
		expect(puts[0].rkey).toBe('3oldtile00001');
		expect(puts[0].value.tile.prev).toEqual({ $link: OLD });
	});
});

describe('findExistingTile', () => {
	const record = (rkey: string, cid: string, name: string) => ({
		uri: `at://did:plc:alice/ing.dasl.masl/${rkey}`,
		cid: `bafyrecord${rkey}`,
		value: { $type: 'ing.dasl.masl', cid, tile: { name, resources: {} } }
	});
	const records = [record('3aaa', A, 'Other'), record('3bbb', B, 'Hello')];

	it('finds the tile the file names as prev, before one with the same name', async () => {
		const tile = hello();
		tile.manifest.prev = { $link: A };
		expect(await findExistingTile(fakeRepo({ records }).repo, tile)).toEqual({ rkey: '3aaa', cid: A, name: 'Other' });
	});

	it('finds a tile with the same name', async () => {
		expect(await findExistingTile(fakeRepo({ records }).repo, hello())).toEqual({ rkey: '3bbb', cid: B, name: 'Hello' });
	});

	it('passes over a record whose cid isn’t a CID: it can’t be named as prev', async () => {
		const broken = [record('3ccc', 'not-a-cid', 'Hello'), ...records];
		expect(await findExistingTile(fakeRepo({ records: broken }).repo, hello())).toEqual({ rkey: '3bbb', cid: B, name: 'Hello' });
	});

	it('finds nothing when neither matches', async () => {
		expect(await findExistingTile(fakeRepo({ records: [records[0]] }).repo, hello())).toBeNull();
	});
});
