import { describe, expect, it, vi } from 'vitest';
import feed from '../../../tests/fixtures/appmosphere-feed.json';
import { appmosphereSource, parseSizes, requestIndex } from './appmosphere';

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const urlOf = (input: RequestInfo | URL) => new URL(input instanceof Request ? input.url : input.toString());

describe('appmosphere source', () => {
	it('pages the feed until the cursor is null', async () => {
		const [first, second, third] = [feed.tiles.slice(0, 3), feed.tiles.slice(3, 6), feed.tiles.slice(6)];
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			expect(url.pathname).toBe('/api/feed');
			expect(url.searchParams.get('limit')).toBe('100');
			const cursor = url.searchParams.get('cursor');
			if (!cursor) return json({ cursor: 'c1', tiles: first });
			if (cursor === 'c1') return json({ cursor: 'c2', tiles: second });
			return json({ cursor: null, tiles: third });
		});
		const tiles = await appmosphereSource(fetchFn as typeof fetch).all();
		expect(fetchFn).toHaveBeenCalledTimes(3);
		expect(tiles).toHaveLength(feed.tiles.length);
		expect(tiles.map((t) => t.uri)).toEqual(feed.tiles.map((t) => t.uri));
	});

	it('maps fields, dropping nulls and parsing screenshot sizes', async () => {
		const fetchFn = vi.fn(async () => json(feed));
		const tiles = await appmosphereSource(fetchFn as typeof fetch).all();
		const dice = tiles.find((t) => t.name === 'Dice')!;
		expect(dice.screenshots[0]).toMatchObject({ width: 800, height: 800 });
		expect(dice.sizing).toEqual({ width: 360, height: 360 });
		expect(dice.did).toMatch(/^did:/);
		expect(dice.iconUrl).toMatch(/^https:\/\/appmosphe\.re\/img\//);
		const noIcon = tiles.find((t) => t.name.startsWith('Napa'))!;
		expect(noIcon.iconUrl).toBeUndefined();
		expect(noIcon.themeColor).toBeUndefined();
		const noSizing = tiles.find((t) => t.name === 'My Atmosphere Unpacked')!;
		expect(noSizing.sizing).toBeUndefined();
		expect(noSizing.categories).toEqual([]);
		for (const t of tiles) expect(typeof t.likeCount).toBe('number');
	});

	it('skips malformed items', async () => {
		const fetchFn = vi.fn(async () =>
			json({ cursor: null, tiles: [{ name: 'no uri' }, null, { ...feed.tiles[0], uri: 'https://nope' }, feed.tiles[1]] })
		);
		const tiles = await appmosphereSource(fetchFn as typeof fetch).all();
		expect(tiles.map((t) => t.uri)).toEqual([feed.tiles[1].uri]);
	});

	it('get() looks up one tile and gives null for a 404', async () => {
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			if (url.pathname === '/api/tiles/alice.test/3abc') return json(feed.tiles[0]);
			return json({ error: 'No such tile is indexed.' }, 404);
		});
		const source = appmosphereSource(fetchFn as typeof fetch);
		await expect(source.get('alice.test', '3abc')).resolves.toMatchObject({ name: feed.tiles[0].name });
		await expect(source.get('alice.test', 'missing')).resolves.toBeNull();
	});

	it('throws when the service fails, so the catalogue can fall back', async () => {
		const fetchFn = vi.fn(async () => json({ error: 'boom' }, 503));
		await expect(appmosphereSource(fetchFn as typeof fetch).all()).rejects.toThrow();
	});

	it('requestIndex posts the actor and ignores errors', async () => {
		const fetchFn = vi.fn(async () => {
			throw new TypeError('offline');
		});
		await expect(requestIndex('did:plc:x', fetchFn as typeof fetch)).resolves.toBeUndefined();
		expect(fetchFn).toHaveBeenCalledWith(
			'https://appmosphe.re/api/index',
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ actor: 'did:plc:x' }) })
		);
	});
});

describe('parseSizes', () => {
	it('reads WxH and ignores anything else', () => {
		expect(parseSizes('1600x900')).toEqual({ width: 1600, height: 900 });
		expect(parseSizes('1600X900 800x450')).toEqual({ width: 1600, height: 900 });
		expect(parseSizes(null)).toEqual({});
		expect(parseSizes('any')).toEqual({});
		expect(parseSizes('0x0')).toEqual({});
	});
});
