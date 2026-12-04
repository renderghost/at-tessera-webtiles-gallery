import { describe, expect, it, vi } from 'vitest';
import { Catalogue } from './catalogue.svelte';
import type { DirectorySource, DirectoryTile } from './types';

function tile(over: Partial<DirectoryTile> & { name: string }): DirectoryTile {
	const rkey = over.rkey ?? over.name.toLowerCase().replace(/\W+/g, '');
	return {
		uri: `at://did:plc:x/ing.dasl.masl/${rkey}`,
		did: 'did:plc:x',
		rkey,
		categories: [],
		screenshots: [],
		likeCount: 0,
		createdAt: '2026-12-01T00:00:00.000Z',
		...over
	};
}

const TILES = [
	tile({ name: 'Dice', description: 'Roll some dice', categories: ['games'], likeCount: 3, createdAt: '2026-12-01T00:00:00.000Z', handle: 'maker.test' }),
	tile({ name: 'Galaga', description: 'Arcade classic with dice-free fun', categories: ['games', 'arcade'], likeCount: 9, createdAt: '2026-11-01T00:00:00.000Z', handle: 'arcade.test' }),
	tile({ name: 'Weather', description: 'Forecast', categories: ['tools'], likeCount: 3, createdAt: '2026-12-03T00:00:00.000Z', handle: 'dicey.test', did: 'did:plc:dicey' }),
	tile({ name: 'Notes', categories: ['tools'], likeCount: 0, createdAt: '2026-12-02T00:00:00.000Z', handle: 'maker.test' })
];

function source(name: 'appmosphere' | 'relay', impl: () => Promise<DirectoryTile[]>): DirectorySource {
	return { name, all: vi.fn(impl), get: vi.fn(async () => null) };
}

function memoryCache() {
	const data = new Map<string, unknown>();
	return { data, get: async <T>(k: string) => data.get(k) as T | undefined, set: async (k: string, v: unknown) => void data.set(k, v) };
}

describe('Catalogue', () => {
	it('uses the primary source and caches it', async () => {
		const cache = memoryCache();
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), cache);
		await cat.refresh();
		expect(cat.source).toBe('appmosphere');
		expect(cat.tiles).toHaveLength(4);
		expect(cache.data.size).toBe(1);
	});

	it('falls back to the relay when the primary throws, then to the cache', async () => {
		const cache = memoryCache();
		const relay = source('relay', async () => TILES.slice(0, 2));
		const cat = new Catalogue(source('appmosphere', async () => { throw new Error('down'); }), relay, cache);
		await cat.refresh();
		expect(cat.source).toBe('relay');
		expect(cat.tiles).toHaveLength(2);

		const broken = new Catalogue(
			source('appmosphere', async () => { throw new Error('down'); }),
			source('relay', async () => { throw new Error('down too'); }),
			cache
		);
		await broken.refresh();
		expect(broken.source).toBe('cache');
		expect(broken.tiles).toHaveLength(2);
	});

	it('reports an error when every source fails and nothing is cached', async () => {
		const cat = new Catalogue(
			source('appmosphere', async () => { throw new Error('down'); }),
			source('relay', async () => { throw new Error('down'); }),
			memoryCache()
		);
		await cat.refresh();
		expect(cat.tiles).toEqual([]);
		expect(cat.error).toBeTruthy();
	});

	it('times the primary out after 8 seconds', async () => {
		vi.useFakeTimers();
		try {
			const primary: DirectorySource = {
				name: 'appmosphere',
				all: (signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
				get: async () => null
			};
			const cat = new Catalogue(primary, source('relay', async () => TILES), memoryCache());
			const done = cat.refresh();
			await vi.advanceTimersByTimeAsync(8000);
			await done;
			expect(cat.source).toBe('relay');
		} finally {
			vi.useRealTimers();
		}
	});

	it('ranks text matches name > handle > description', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		await cat.refresh();
		expect(cat.query({ text: 'DICE', sort: 'newest' }).map((t) => t.name)).toEqual(['Dice', 'Weather', 'Galaga']);
		expect(cat.query({ text: '  ', sort: 'newest' })).toHaveLength(4);
		expect(cat.query({ text: 'zzz', sort: 'newest' })).toEqual([]);
	});

	it('filters by category and author', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		await cat.refresh();
		expect(cat.query({ category: 'tools', sort: 'newest' }).map((t) => t.name)).toEqual(['Weather', 'Notes']);
		expect(cat.query({ author: 'maker.test', sort: 'newest' }).map((t) => t.name)).toEqual(['Notes', 'Dice']);
		expect(cat.query({ author: 'did:plc:dicey', sort: 'newest' }).map((t) => t.name)).toEqual(['Weather']);
	});

	it('sorts by newest, or by likes then newest', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		await cat.refresh();
		expect(cat.query({ sort: 'newest' }).map((t) => t.name)).toEqual(['Weather', 'Notes', 'Dice', 'Galaga']);
		expect(cat.query({ sort: 'liked' }).map((t) => t.name)).toEqual(['Galaga', 'Weather', 'Dice', 'Notes']);
	});

	it('counts categories', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		await cat.refresh();
		expect(cat.categories()).toEqual([
			{ name: 'games', count: 2 },
			{ name: 'tools', count: 2 },
			{ name: 'arcade', count: 1 }
		]);
	});

	it('get() asks the primary then the fallback', async () => {
		const primary = source('appmosphere', async () => []);
		const relay = source('relay', async () => []);
		(relay.get as ReturnType<typeof vi.fn>).mockResolvedValue(TILES[0]);
		const cat = new Catalogue(primary, relay, memoryCache());
		await expect(cat.get('maker.test', 'dice')).resolves.toBe(TILES[0]);
		expect(primary.get).toHaveBeenCalledWith('maker.test', 'dice');
	});
});

describe('Catalogue.byUri', () => {
	it('finds a known tile by its at:// URI, and nothing for an unknown one', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		expect(cat.byUri(TILES[1].uri)).toBeUndefined();
		await cat.refresh();
		expect(cat.byUri(TILES[1].uri)?.name).toBe('Galaga');
		expect(cat.byUri('at://did:plc:x/ing.dasl.masl/nope')).toBeUndefined();
	});
});

describe('Catalogue.ensure', () => {
	it('looks up a tile the feed does not list, once, and remembers it', async () => {
		const extra = tile({ name: 'Hidden gem', rkey: 'gem', did: 'did:plc:gem' });
		extra.uri = 'at://did:plc:gem/ing.dasl.masl/gem';
		const primary = source('appmosphere', async () => TILES);
		const fallback = source('relay', async () => []);
		(fallback.get as ReturnType<typeof vi.fn>).mockImplementation(async () => extra);
		const cat = new Catalogue(primary, fallback, memoryCache());
		await cat.refresh();

		await cat.ensure(TILES[0].uri);
		expect(primary.get).not.toHaveBeenCalled();

		await Promise.all([cat.ensure(extra.uri), cat.ensure(extra.uri)]);
		expect(primary.get).toHaveBeenCalledTimes(1);
		expect(primary.get).toHaveBeenCalledWith('did:plc:gem', 'gem');
		expect(cat.byUri(extra.uri)?.name).toBe('Hidden gem');
	});

	it('looks up at most four unlisted tiles at a time', async () => {
		const primary = source('appmosphere', async () => []);
		const fallback = source('relay', async () => []);
		let inFlight = 0;
		let most = 0;
		(primary.get as ReturnType<typeof vi.fn>).mockImplementation(async () => {
			most = Math.max(most, ++inFlight);
			await new Promise((r) => setTimeout(r, 5));
			inFlight--;
			return null;
		});
		const cat = new Catalogue(primary, fallback, memoryCache());
		await Promise.all(Array.from({ length: 20 }, (_, i) => cat.ensure(`at://did:plc:x/ing.dasl.masl/t${i}`)));
		expect(primary.get).toHaveBeenCalledTimes(20);
		expect(most).toBe(4);
	});

	it('does not ask again after a failed lookup', async () => {
		const primary = source('appmosphere', async () => []);
		const fallback = source('relay', async () => []);
		(fallback.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));
		const cat = new Catalogue(primary, fallback, memoryCache());
		const uri = 'at://did:plc:x/ing.dasl.masl/missing';
		await cat.ensure(uri);
		await cat.ensure(uri);
		expect(fallback.get).toHaveBeenCalledTimes(1);
		expect(cat.byUri(uri)).toBeUndefined();
	});
});

describe('Catalogue.know', () => {
	it('remembers a tile found another way, without overriding the feed’s', async () => {
		const cat = new Catalogue(source('appmosphere', async () => TILES), source('relay', async () => []), memoryCache());
		await cat.refresh();
		const found = tile({ name: 'Linked', did: 'did:plc:other', uri: 'at://did:plc:other/ing.dasl.masl/linked' });
		cat.know(found);
		expect(cat.byUri(found.uri)).toEqual(found);
		// Learnt again: the newer copy stands.
		cat.know({ ...found, name: 'Linked again' });
		expect(cat.byUri(found.uri)?.name).toBe('Linked again');
		// The feed lists Dice already: what it says stays.
		cat.know({ ...TILES[0], name: 'Not Dice' });
		expect(cat.byUri(TILES[0].uri)?.name).toBe('Dice');
	});
});
