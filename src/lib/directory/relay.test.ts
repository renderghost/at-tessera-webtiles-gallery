import { describe, expect, it, vi } from 'vitest';
import { relaySource } from './relay';

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const urlOf = (input: RequestInfo | URL) => new URL(input instanceof Request ? input.url : input.toString());

const DID = 'did:plc:makercccccccccccccccccccc';

const record = {
	uri: `at://${DID}/ing.dasl.masl/3mdice`,
	cid: 'bafyreirecord',
	value: {
		$type: 'ing.dasl.masl',
		cid: 'bafyreimanifest',
		createdAt: '2026-12-01T00:00:00.000Z',
		tile: {
			name: 'Dice',
			description: 'Roll some dice',
			categories: ['games'],
			icons: [{ src: '/icon.png', sizes: '192x192' }],
			screenshots: [{ src: 'shot.png', sizes: '1200x675' }],
			sizing: { width: 360, height: 360 },
			theme_color: '#123456',
			background_color: '#fefefe',
			resources: {
				'/': { src: { $type: 'blob', ref: { $link: 'bafkreiindex' }, mimeType: 'text/html', size: 10 } },
				'/icon.png': { src: { $type: 'blob', ref: { $link: 'bafkreiicon' }, mimeType: 'image/png', size: 10 } },
				'/shot.png': { src: { $link: 'bafkreishot' } }
			}
		}
	}
};

describe('relay source', () => {
	it('lists repos with the collection, resolves each PDS and maps their records', async () => {
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			if (url.pathname === '/xrpc/com.atproto.sync.listReposByCollection') {
				expect(url.searchParams.get('collection')).toBe('ing.dasl.masl');
				return json({ repos: [{ did: DID }] });
			}
			if (url.pathname === '/xrpc/com.atproto.repo.listRecords') {
				expect(url.origin).toBe('https://pds.maker.social');
				return json({ records: [record, { uri: 'at://x/ing.dasl.masl/bad', cid: 'c', value: { nope: true } }] });
			}
			throw new Error(`unexpected ${url}`);
		});
		const resolve = vi.fn(async (did: string) => ({ did, handle: 'maker.test', pds: 'https://pds.maker.social' }));
		const tiles = await relaySource(fetchFn as typeof fetch, resolve).all();
		expect(resolve).toHaveBeenCalledWith(DID);
		expect(tiles).toHaveLength(1);
		const blob = (cid: string) =>
			`https://pds.maker.social/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=${cid}`;
		expect(tiles[0]).toEqual({
			uri: record.uri,
			did: DID,
			rkey: '3mdice',
			handle: 'maker.test',
			name: 'Dice',
			description: 'Roll some dice',
			categories: ['games'],
			iconUrl: blob('bafkreiicon'),
			screenshots: [{ url: blob('bafkreishot'), width: 1200, height: 675 }],
			sizing: { width: 360, height: 360 },
			themeColor: '#123456',
			backgroundColor: '#fefefe',
			likeCount: 0,
			createdAt: '2026-12-01T00:00:00.000Z',
			manifestCid: 'bafyreimanifest',
			author: { did: DID, handle: 'maker.test' }
		});
	});

	it('skips repos whose PDS cannot be resolved or read', async () => {
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			if (url.pathname.endsWith('listReposByCollection')) return json({ repos: [{ did: 'did:plc:a' }, { did: 'did:plc:b' }] });
			return json({ error: 'down' }, 500);
		});
		const resolve = vi.fn(async (did: string) => {
			if (did === 'did:plc:a') throw new Error('nope');
			return { did, pds: 'https://pds.b.social' };
		});
		await expect(relaySource(fetchFn as typeof fetch, resolve).all()).resolves.toEqual([]);
	});

	it('get() reads one record from the author PDS', async () => {
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			if (url.pathname === '/xrpc/com.atproto.repo.getRecord') {
				if (url.searchParams.get('rkey') === '3mdice') return json(record);
				return json({ error: 'RecordNotFound' }, 400);
			}
			throw new Error(`unexpected ${url}`);
		});
		const resolve = vi.fn(async (did: string) => ({ did: DID, handle: 'maker.test', pds: 'https://pds.maker.social' }));
		const source = relaySource(fetchFn as typeof fetch, resolve);
		await expect(source.get('maker.test', '3mdice')).resolves.toMatchObject({ name: 'Dice', did: DID });
		await expect(source.get('maker.test', 'gone')).resolves.toBeNull();
	});

	it('never reads from a PDS that is not a public https host', async () => {
		const fetchFn = vi.fn(async () => json(record));
		for (const pds of ['http://pds.maker.social', 'https://192.168.1.1', 'https://localhost', 'https://pds.maker.social:8443', 'https://intranet.corp']) {
			const source = relaySource(fetchFn as typeof fetch, async () => ({ did: DID, handle: 'maker.test', pds }));
			await expect(source.get(DID, '3mdice')).resolves.toBeNull();
		}
		expect(fetchFn).not.toHaveBeenCalled();
	});
});
