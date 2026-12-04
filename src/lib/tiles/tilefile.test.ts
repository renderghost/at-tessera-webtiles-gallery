import { readFileSync } from 'node:fs';
import { encode } from '@atcute/cbor';
import { CODEC_RAW, createSync, toString as cidToString } from '@atcute/cid';
import { describe, expect, it } from 'vitest';
import { parseTileFile, TileFileError, type TileFileErrorKind } from './tilefile';

const hello = () => new Uint8Array(readFileSync('tests/fixtures/hello.tile'));
const text = (s: string) => new TextEncoder().encode(s);
const rawCid = (bytes: Uint8Array) => cidToString(createSync(CODEC_RAW, bytes));

function varint(n: number): number[] {
	const out: number[] = [];
	while (n >= 0x80) {
		out.push((n & 0x7f) | 0x80);
		n >>>= 7;
	}
	out.push(n);
	return out;
}

/** A .tile as the writer makes one: the manifest as the CAR header, then each file as a raw block. */
function tileCar(head: Record<string, unknown>, blocks: Uint8Array[]): Uint8Array {
	const meta = encode({ version: 1, roots: [], ...head });
	const parts: number[] = [...varint(meta.length), ...meta];
	for (const bytes of blocks) parts.push(...varint(36 + bytes.length), ...createSync(CODEC_RAW, bytes).bytes, ...bytes);
	return new Uint8Array(parts);
}

function kindOf(fn: () => unknown): TileFileErrorKind | 'none' | 'other' {
	try {
		fn();
		return 'none';
	} catch (err) {
		return err instanceof TileFileError ? err.kind : 'other';
	}
}

describe('parseTileFile', () => {
	it('reads hello.tile: manifest, resources and CIDs', () => {
		const tile = parseTileFile(hello());
		expect(tile.manifest.name).toBe('Hello');
		expect(tile.manifest.description).toBe('Says hello.');
		expect(tile.manifest.sizing).toEqual({ width: 400, height: 300 });
		expect(tile.manifest).not.toHaveProperty('version');
		expect(tile.manifest).not.toHaveProperty('roots');
		expect([...tile.resources.keys()].sort()).toEqual(['/', '/icon.svg', '/style.css', '/theme.css']);

		const root = tile.resources.get('/')!;
		expect(root.headers).toEqual({ 'content-type': 'text/html' });
		expect(new TextDecoder().decode(root.bytes)).toContain('Hello');
		expect(root.cid).toBe(rawCid(root.bytes));
		// The same bytes under two paths are one file.
		expect(tile.resources.get('/theme.css')!.cid).toBe(tile.resources.get('/style.css')!.cid);
		const distinct = new Map([...tile.resources.values()].map((r) => [r.cid, r.bytes.length]));
		expect(tile.totalSize).toBe([...distinct.values()].reduce((a, b) => a + b, 0));
		expect(tile.headerCid).toMatch(/^bafyrei[a-z2-7]{52}$/);
	});

	it('a corrupted block is an integrity error', () => {
		const bytes = hello();
		bytes[bytes.length - 1] ^= 0xff;
		expect(kindOf(() => parseTileFile(bytes))).toBe('integrity');
	});

	it('a file that isn’t a CAR is not-car', () => {
		expect(kindOf(() => parseTileFile(text('<!doctype html><p>not a tile')))).toBe('not-car');
		expect(kindOf(() => parseTileFile(new Uint8Array(0)))).toBe('not-car');
		// A CAR with no manifest in its header.
		expect(kindOf(() => parseTileFile(tileCar({}, [])))).toBe('not-car');
	});

	it('a tile with no name is no-name', () => {
		const page = text('<p>hi');
		expect(kindOf(() => parseTileFile(tileCar({ resources: { '/': { src: { $link: rawCid(page) } } } }, [page])))).toBe('no-name');
		expect(kindOf(() => parseTileFile(tileCar({ name: '  ', resources: { '/': { src: { $link: rawCid(page) } } } }, [page])))).toBe('no-name');
	});

	it('a tile with no “/” is no-root', () => {
		const page = text('<p>hi');
		expect(kindOf(() => parseTileFile(tileCar({ name: 'X', resources: { '/other.html': { src: { $link: rawCid(page) } } } }, [page])))).toBe('no-root');
	});

	it('a resource whose block isn’t in the file is missing-block', () => {
		const page = text('<p>hi');
		const css = text('p{}');
		const head = { name: 'X', resources: { '/': { src: { $link: rawCid(page) } }, '/s.css': { src: { $link: rawCid(css) } } } };
		expect(kindOf(() => parseTileFile(tileCar(head, [page])))).toBe('missing-block');
		expect(kindOf(() => parseTileFile(tileCar({ name: 'X', resources: { '/': {} } }, [page])))).toBe('missing-block');
	});
});
