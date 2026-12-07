import { describe, expect, it } from 'vitest';
import { diffWrites, writeStrategy } from './diff';
import { emptyGallery, type Gallery, type Page, type TileEntry } from './model';
import { addPage, addTile, deletePage, movePage, renamePage, setTileCardWidth, setTileView, touch } from './ops';

const DID = 'did:plc:owneraaaaaaaaaaaaaaaaaaa';
const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-04T12:00:00.000Z';
const P = 'host.renderg.tessera.page';
const G = 'host.renderg.tessera.gallery';
const tile = (id: string): TileEntry => ({ id, uri: `at://did:plc:makercccccccccccccccccccc/ing.dasl.masl/${id}`, addedAt: T0 });
const page = (rkey: string, name: string, tiles: TileEntry[] = []): Page => ({ rkey, name, tiles, createdAt: T0, updatedAt: T0, cid: `cid-${rkey}` });
const pageUri = (rkey: string) => `at://${DID}/${P}/${rkey}`;

function persisted(): Gallery {
	return { did: DID, persisted: true, galleryCid: 'cid-g', galleryCreatedAt: T0, pages: [page('p1', 'Home', [tile('a')]), page('p2', 'Games')] };
}

describe('diffWrites', () => {
	it('writes nothing for an untouched first-run gallery', () => {
		const g = emptyGallery(DID, 'home', T0);
		expect(diffWrites(g, renamePage('home', 'Start')(g), T1)).toEqual([]);
	});

	it('a rewrite puts back what Tessera did not understand', () => {
		const hidden = [{ id: 'h', uri: 'at://maker.test/ing.dasl.masl/x', addedAt: T0 }, 42];
		const kept: Page = { ...page('p1', 'Home', [{ ...tile('a'), extra: { pinned: true } }]), keep: { fields: { note: 'kept' }, hiddenRefs: hidden } };
		const prev: Gallery = { ...persisted(), pages: [kept, page('p2', 'Games')] };
		expect(diffWrites(prev, renamePage('p1', 'Start')(prev), T1)[0]).toHaveProperty('value', { note: 'kept', $type: P, name: 'Start', tiles: [{ pinned: true, ...tile('a') }, ...hidden], createdAt: T0, updatedAt: T1 });
	});

	it('writes a tile\'s view with its entry', () => {
		const prev = persisted();
		const next = touch(T1, prev)(setTileView('p1', 'a', 'actual')(prev));
		expect(diffWrites(prev, next, T1)[0]).toHaveProperty('value.tiles', [{ ...tile('a'), view: 'actual' }]);
	});

	it('writes a tile\'s card width with its entry', () => {
		const prev = persisted();
		const next = touch(T1, prev)(setTileCardWidth('p1', 'a', 'full')(prev));
		expect(diffWrites(prev, next, T1)[0]).toHaveProperty('value.tiles', [{ ...tile('a'), cardWidth: 'full' }]);
	});

	it('first persist creates the page and the gallery', () => {
		const prev = emptyGallery(DID, 'home', T0);
		const next = touch(T1, prev)(addTile('home', tile('a'))(prev));
		const writes = diffWrites(prev, next, T1);
		expect(writes).toEqual([
			{
				action: 'create',
				collection: P,
				rkey: 'home',
				value: { $type: P, name: 'Home', tiles: [tile('a')], createdAt: T0, updatedAt: T1 }
			},
			{ action: 'create', collection: G, rkey: 'self', value: { $type: G, pages: [pageUri('home')], createdAt: T1, updatedAt: T1 } }
		]);
		expect(writeStrategy(writes)).toBe('apply');
	});

	it('rename is one page update with strategy put', () => {
		const prev = persisted();
		const next = touch(T1, prev)(renamePage('p2', 'Play')(prev));
		const writes = diffWrites(prev, next, T1);
		expect(writes).toEqual([
			{ action: 'update', collection: P, rkey: 'p2', value: { $type: P, name: 'Play', tiles: [], createdAt: T0, updatedAt: T1 } }
		]);
		expect(writeStrategy(writes)).toBe('put');
	});

	it('reordering pages is a gallery update only', () => {
		const prev = persisted();
		const writes = diffWrites(prev, movePage('p2', 0)(prev), T1);
		expect(writes).toEqual([
			{ action: 'update', collection: G, rkey: 'self', value: { $type: G, pages: [pageUri('p2'), pageUri('p1')], createdAt: T0, updatedAt: T1 } }
		]);
		expect(writeStrategy(writes)).toBe('put');
	});

	it('deleting a page deletes it and updates the gallery', () => {
		const prev = persisted();
		const writes = diffWrites(prev, deletePage('p2')(prev), T1);
		expect(writes).toEqual([
			{ action: 'delete', collection: P, rkey: 'p2' },
			{ action: 'update', collection: G, rkey: 'self', value: { $type: G, pages: [pageUri('p1')], createdAt: T0, updatedAt: T1 } }
		]);
		expect(writeStrategy(writes)).toBe('apply');
	});

	it('adding a page creates it and updates the gallery', () => {
		const prev = persisted();
		const fresh: Page = { rkey: 'p3', name: 'New', tiles: [], createdAt: T1, updatedAt: T1 };
		const writes = diffWrites(prev, addPage(fresh)(prev), T1);
		expect(writes.map((w) => `${w.action} ${w.collection} ${w.rkey}`)).toEqual([`create ${P} p3`, `update ${G} self`]);
	});

	it('deleting the last page leaves the gallery with no pages and does not write the draft Home', () => {
		const prev: Gallery = { ...persisted(), pages: [page('p1', 'Home')] };
		const home: Page = { rkey: 'h2', name: 'Home', tiles: [], createdAt: T1, updatedAt: T1, draft: true };
		const writes = diffWrites(prev, deletePage('p1', home)(prev), T1);
		expect(writes).toEqual([
			{ action: 'delete', collection: P, rkey: 'p1' },
			{ action: 'update', collection: G, rkey: 'self', value: { $type: G, pages: [], createdAt: T0, updatedAt: T1 } }
		]);
	});

	it('a draft page is created once it gets a tile', () => {
		const prev: Gallery = { ...persisted(), pages: [{ rkey: 'h2', name: 'Home', tiles: [], createdAt: T1, updatedAt: T1, draft: true }] };
		const writes = diffWrites(prev, addTile('h2', tile('z'))(prev), T1);
		expect(writes.map((w) => `${w.action} ${w.collection} ${w.rkey}`)).toEqual([`create ${P} h2`, `update ${G} self`]);
	});

	it('emits nothing when nothing changed', () => {
		const g = persisted();
		expect(diffWrites(g, g, T1)).toEqual([]);
	});
});

describe('writeStrategy', () => {
	it('puts a single create or update and applies anything else', () => {
		expect(writeStrategy([{ action: 'create', collection: P, rkey: 'a', value: {} }])).toBe('put');
		expect(writeStrategy([{ action: 'delete', collection: P, rkey: 'a' }])).toBe('apply');
		expect(writeStrategy([])).toBe('apply');
	});
});
