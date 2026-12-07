import { describe, expect, it } from 'vitest';
import { MAX_TILES } from './schema';
import { buildGallery, emptyGallery, type Gallery, type Page, type TileEntry } from './model';
import {
	addPage,
	addTile,
	deletePage,
	movePage,
	moveTile,
	moveTileToPage,
	pageOf,
	pagesContaining,
	removeTile,
	renamePage,
	renameTile,
	setPageEmoji,
	setTileEmoji,
	setTileCardWidth,
	setTileView,
	touch
} from './ops';
import type { GalleryRecord, PageRecord } from './schema';

const DID = 'did:plc:owneraaaaaaaaaaaaaaaaaaa';
const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-04T12:00:00.000Z';
const uri = (r: string) => `at://did:plc:makercccccccccccccccccccc/ing.dasl.masl/${r}`;
const entry = (id: string, r = id): TileEntry => ({ id, uri: uri(r), addedAt: T0 });
const page = (rkey: string, name: string, tiles: TileEntry[], cid = `cid-${rkey}`): Page => ({
	rkey,
	name,
	tiles,
	createdAt: T0,
	updatedAt: T0,
	cid
});

function fixture(): Gallery {
	return {
		did: DID,
		persisted: true,
		galleryCid: 'cid-gallery',
		galleryCreatedAt: T0,
		pages: [
			page('p1', 'Home', [entry('a'), entry('b'), entry('c')]),
			page('p2', 'Games', [entry('d'), entry('a2', 'a')]),
			page('p3', 'Work', [])
		]
	};
}

const ids = (g: Gallery, rkey: string) => pageOf(g, rkey)!.tiles.map((t) => t.id);

describe('model', () => {
	it('emptyGallery has one unsaved Home page', () => {
		const g = emptyGallery(DID, 'home1', T1);
		expect(g).toEqual({
			did: DID,
			persisted: false,
			pages: [{ rkey: 'home1', name: 'Home', tiles: [], createdAt: T1, updatedAt: T1, draft: true }]
		});
	});

	it('buildGallery orders pages, appends unlisted ones by createdAt and drops missing ones', () => {
		const pageRec = (rkey: string, name: string, createdAt = T0) => ({
			uri: `at://${DID}/host.renderg.tessera.page/${rkey}`,
			cid: `cid-${rkey}`,
			value: { $type: 'host.renderg.tessera.page', name, tiles: [], createdAt, updatedAt: createdAt } as PageRecord
		});
		const gallery = {
			uri: `at://${DID}/host.renderg.tessera.gallery/self`,
			cid: 'cid-g',
			value: {
				$type: 'host.renderg.tessera.gallery',
				pages: [`at://${DID}/host.renderg.tessera.page/p2`, `at://${DID}/host.renderg.tessera.page/gone`, `at://${DID}/host.renderg.tessera.page/p1`],
				createdAt: T0,
				updatedAt: T0
			} as GalleryRecord
		};
		const g = buildGallery(
			DID,
			gallery,
			[pageRec('p1', 'One'), pageRec('p2', 'Two'), pageRec('p4', 'Four', '2026-12-03T00:00:00.000Z'), pageRec('p3', 'Three', '2026-12-02T00:00:00.000Z')],
			'home',
			T1
		);
		expect(g.pages.map((p) => p.rkey)).toEqual(['p2', 'p1', 'p3', 'p4']);
		expect(g.persisted).toBe(true);
		expect(g.galleryCid).toBe('cid-g');
		expect(g.pages[0].cid).toBe('cid-p2');
	});

	it('buildGallery with no pages gives an empty gallery, keeping a gallery record if present', () => {
		expect(buildGallery(DID, null, [], 'home', T1)).toEqual(emptyGallery(DID, 'home', T1));
		const g = buildGallery(
			DID,
			{ uri: 'x', cid: 'cid-g', value: { $type: 'host.renderg.tessera.gallery', pages: [], createdAt: T0, updatedAt: T0 } },
			[],
			'home',
			T1
		);
		expect(g.persisted).toBe(true);
		expect(g.galleryCid).toBe('cid-g');
		expect(g.pages).toHaveLength(1);
		expect(g.pages[0].draft).toBe(true);
	});
});

describe('ops', () => {
	it('never mutate their input', () => {
		const g = fixture();
		const snapshot = structuredClone(g);
		addTile('p1', entry('z'))(g);
		removeTile('p1', 'a')(g);
		moveTile('p1', 'a', 2)(g);
		renamePage('p1', 'X')(g);
		deletePage('p1')(g);
		movePage('p1', 2)(g);
		expect(g).toEqual(snapshot);
	});

	it('addTile appends and is a no-op when the page already has the uri', () => {
		const g = fixture();
		expect(ids(addTile('p1', entry('z'))(g), 'p1')).toEqual(['a', 'b', 'c', 'z']);
		const same = addTile('p1', { ...entry('other', 'b') })(g);
		expect(same).toBe(g);
		// The same tile may sit on a different page.
		expect(ids(addTile('p3', entry('n', 'a'))(g), 'p3')).toEqual(['n']);
	});

	it('addTile refuses a tile past the 500-tile cap', () => {
		const g = fixture();
		const full = { ...g, pages: g.pages.map((p) => (p.rkey === 'p1' ? { ...p, tiles: Array.from({ length: MAX_TILES }, (_, i) => entry(`f${i}`)) } : p)) };
		expect(addTile('p1', entry('z'))(full)).toBe(full);
	});

	it('removeTile removes one entry by id', () => {
		expect(ids(removeTile('p1', 'b')(fixture()), 'p1')).toEqual(['a', 'c']);
	});

	it('moveTile moves within a page and clamps the index', () => {
		const g = fixture();
		expect(ids(moveTile('p1', 'a', 2)(g), 'p1')).toEqual(['b', 'c', 'a']);
		expect(ids(moveTile('p1', 'c', 0)(g), 'p1')).toEqual(['c', 'a', 'b']);
		expect(ids(moveTile('p1', 'a', 99)(g), 'p1')).toEqual(['b', 'c', 'a']);
		expect(ids(moveTile('p1', 'c', -5)(g), 'p1')).toEqual(['c', 'a', 'b']);
		expect(moveTile('p1', 'missing', 1)(g)).toBe(g);
	});

	it('renameTile sets and clears a label', () => {
		const named = renameTile('p1', 'a', 'Dice')(fixture());
		expect(pageOf(named, 'p1')!.tiles[0].label).toBe('Dice');
		const cleared = renameTile('p1', 'a', undefined)(named);
		expect(pageOf(cleared, 'p1')!.tiles[0]).not.toHaveProperty('label');
		const blank = renameTile('p1', 'a', '   ')(named);
		expect(pageOf(blank, 'p1')!.tiles[0]).not.toHaveProperty('label');
	});

	it('setTileView saves Actual size and clears back to Fill', () => {
		const g = fixture();
		const actual = setTileView('p1', 'a', 'actual')(g);
		expect(pageOf(actual, 'p1')!.tiles[0].view).toBe('actual');
		expect(setTileView('p1', 'a', 'actual')(actual)).toBe(actual);
		expect(pageOf(setTileView('p1', 'a', 'fill')(actual), 'p1')!.tiles[0]).not.toHaveProperty('view');
		expect(pageOf(setTileView('p1', 'a', undefined)(actual), 'p1')!.tiles[0]).not.toHaveProperty('view');
		expect(setTileView('p1', 'a', 'fill')(g)).toBe(g);
		expect(setTileView('p1', 'missing', 'actual')(g)).toBe(g);
	});

	it('setTileCardWidth saves a width and clears it', () => {
		const g = fixture();
		const full = setTileCardWidth('p1', 'a', 'full')(g);
		expect(pageOf(full, 'p1')!.tiles[0].cardWidth).toBe('full');
		expect(setTileCardWidth('p1', 'a', 'full')(full)).toBe(full);
		expect(pageOf(setTileCardWidth('p1', 'a', undefined)(full), 'p1')!.tiles[0]).not.toHaveProperty('cardWidth');
		expect(setTileCardWidth('p1', 'a', undefined)(g)).toBe(g);
		expect(setTileCardWidth('p1', 'missing', 'full')(g)).toBe(g);
	});

	it('a choice replaces a view or width Tessera did not know, so it does not come back', () => {
		const g = fixture();
		const strange = { ...g, pages: g.pages.map((p) => (p.rkey === 'p1' ? { ...p, tiles: p.tiles.map((t, i) => (i === 0 ? { ...t, extra: { view: 'zoom', cardWidth: 'square', pinned: true } } : t)) } : p)) };
		const filled = pageOf(setTileView('p1', 'a', 'fill')(strange), 'p1')!.tiles[0];
		expect(filled.extra).toEqual({ cardWidth: 'square', pinned: true });
		const wide = pageOf(setTileCardWidth('p1', 'a', undefined)(strange), 'p1')!.tiles[0];
		expect(wide.extra).toEqual({ view: 'zoom', pinned: true });
		const both = pageOf(setTileCardWidth('p1', 'a', 'full')(setTileView('p1', 'a', 'actual')(strange)), 'p1')!.tiles[0];
		expect(both).toMatchObject({ view: 'actual', cardWidth: 'full', extra: { pinned: true } });
	});

	it('setTileEmoji sets and clears an override, ignoring more than one grapheme', () => {
		const set = setTileEmoji('p1', 'a', '🎲')(fixture());
		expect(pageOf(set, 'p1')!.tiles[0].emoji).toBe('🎲');
		expect(pageOf(setTileEmoji('p1', 'a', undefined)(set), 'p1')!.tiles[0]).not.toHaveProperty('emoji');
		expect(setTileEmoji('p1', 'a', '🎲🎲')(set)).toBe(set);
	});

	it('moveTileToPage moves an entry to the end of another page', () => {
		const g = moveTileToPage('p1', 'b', 'p3')(fixture());
		expect(ids(g, 'p1')).toEqual(['a', 'c']);
		expect(ids(g, 'p3')).toEqual(['b']);
	});

	it('moveTileToPage is blocked when the target already has the tile', () => {
		const g = fixture();
		expect(moveTileToPage('p1', 'a', 'p2')(g)).toBe(g);
		expect(moveTileToPage('p1', 'a', 'p1')(g)).toBe(g);
	});

	it('moveTileToPage is blocked when the target is full, keeping the tile where it was', () => {
		const g = fixture();
		const full = { ...g, pages: g.pages.map((p) => (p.rkey === 'p3' ? { ...p, tiles: Array.from({ length: MAX_TILES }, (_, i) => entry(`f${i}`)) } : p)) };
		expect(moveTileToPage('p1', 'b', 'p3')(full)).toBe(full);
	});

	it('addPage inserts at the end or at an index', () => {
		const p = page('p9', 'New', [], undefined);
		expect(addPage(p)(fixture()).pages.map((x) => x.rkey)).toEqual(['p1', 'p2', 'p3', 'p9']);
		expect(addPage(p, 1)(fixture()).pages.map((x) => x.rkey)).toEqual(['p1', 'p9', 'p2', 'p3']);
	});

	it('addPage makes a draft page real: the gallery now has more than one page to keep', () => {
		const g = addPage(page('p9', 'New', [], undefined))(emptyGallery(DID, 'home1', T1));
		expect(g.pages.map((p) => [p.rkey, p.draft ?? false])).toEqual([
			['home1', false],
			['p9', false]
		]);
	});

	it('renamePage renames, truncating to 64 graphemes and ignoring blanks', () => {
		expect(pageOf(renamePage('p2', 'Play')(fixture()), 'p2')!.name).toBe('Play');
		expect(pageOf(renamePage('p2', 'x'.repeat(80))(fixture()), 'p2')!.name).toHaveLength(64);
		const g = fixture();
		expect(renamePage('p2', '  ')(g)).toBe(g);
	});

	it('setPageEmoji sets and clears', () => {
		const g = setPageEmoji('p2', '🎮')(fixture());
		expect(pageOf(g, 'p2')!.emoji).toBe('🎮');
		expect(pageOf(setPageEmoji('p2', undefined)(g), 'p2')).not.toHaveProperty('emoji');
	});

	it('movePage reorders pages with clamping', () => {
		expect(movePage('p1', 2)(fixture()).pages.map((p) => p.rkey)).toEqual(['p2', 'p3', 'p1']);
		expect(movePage('p3', -1)(fixture()).pages.map((p) => p.rkey)).toEqual(['p3', 'p1', 'p2']);
	});

	it('deletePage removes a page', () => {
		expect(deletePage('p2')(fixture()).pages.map((p) => p.rkey)).toEqual(['p1', 'p3']);
	});

	it('deleting the last page leaves an unsaved Home', () => {
		let g = fixture();
		g = deletePage('p1')(g);
		g = deletePage('p2')(g);
		const home: Page = { rkey: 'h2', name: 'Home', tiles: [], createdAt: T1, updatedAt: T1, draft: true };
		g = deletePage('p3', home)(g);
		expect(g.pages).toEqual([home]);
		expect(g.persisted).toBe(true);
	});

	it('touch stamps updatedAt on pages that changed since before', () => {
		const before = fixture();
		const after = touch(T1, before)(renamePage('p2', 'Play')(before));
		expect(pageOf(after, 'p2')!.updatedAt).toBe(T1);
		expect(pageOf(after, 'p1')!.updatedAt).toBe(T0);
		expect(pageOf(after, 'p1')).toBe(pageOf(before, 'p1'));
	});

	it('pagesContaining lists pages that hold a uri', () => {
		expect(pagesContaining(fixture(), uri('a')).map((p) => p.rkey)).toEqual(['p1', 'p2']);
		expect(pagesContaining(fixture(), uri('zzz'))).toEqual([]);
	});
});
