import { describe, expect, it } from 'vitest';
import { MAX_TILES, validateGallery, validatePage } from './schema';

const OWNER = 'did:plc:owneraaaaaaaaaaaaaaaaaaa';
const OTHER = 'did:plc:otherbbbbbbbbbbbbbbbbbbb';
const T = '2026-12-04T10:00:00.000Z';
const tileUri = (rkey: string, did = 'did:plc:makercccccccccccccccccccc') => `at://${did}/ing.dasl.masl/${rkey}`;

function page(extra: Record<string, unknown> = {}) {
	return { $type: 'host.renderg.tessera.page', name: 'Home', tiles: [], createdAt: T, updatedAt: T, ...extra };
}

describe('validatePage', () => {
	it('accepts a well-formed page unchanged', () => {
		const tiles = [{ id: 'a', uri: tileUri('3mc1'), label: 'Dice', emoji: '🎲', addedAt: T }];
		const out = validatePage(page({ emoji: '🏠', tiles }));
		expect(out).toEqual({ page: page({ emoji: '🏠', tiles }), dropped: 0 });
	});

	it('keeps a known view on a tile', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), view: 'actual', addedAt: T }] }))!;
		expect(out.page.tiles[0].view).toBe('actual');
		expect(out.keep).toBeUndefined();
	});

	it('keeps a view it does not know as a field to write back, and shows the tile at Fill', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), view: 'zoom', addedAt: T }] }))!;
		expect(out.page.tiles[0]).not.toHaveProperty('view');
		expect(out.keep?.refFields.a).toEqual({ view: 'zoom' });
	});

	it('drops a view that is not a string', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), view: 3, addedAt: T }] }))!;
		expect(out.page.tiles[0]).not.toHaveProperty('view');
		expect(out.keep).toBeUndefined();
	});

	it('keeps a card width it knows', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), cardWidth: 'portrait', addedAt: T }] }))!;
		expect(out.page.tiles[0].cardWidth).toBe('portrait');
		expect(out.keep).toBeUndefined();
	});

	it('keeps a card width it does not know as a field to write back', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), cardWidth: 'square', addedAt: T }] }))!;
		expect(out.page.tiles[0]).not.toHaveProperty('cardWidth');
		expect(out.keep?.refFields.a).toEqual({ cardWidth: 'square' });
	});

	it('drops a card width that is not a string', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), cardWidth: 2, addedAt: T }] }))!;
		expect(out.page.tiles[0]).not.toHaveProperty('cardWidth');
		expect(out.keep).toBeUndefined();
	});

	it('no longer knows the Fit view: it is kept to write back, and the tile fills its card', () => {
		const out = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), view: 'fit', addedAt: T }] }))!;
		expect(out.page.tiles[0]).not.toHaveProperty('view');
		expect(out.keep?.refFields.a).toEqual({ view: 'fit' });
	});

	it('returns null when name is missing or not a string', () => {
		expect(validatePage(page({ name: undefined }))).toBeNull();
		expect(validatePage(page({ name: 42 }))).toBeNull();
		expect(validatePage(null)).toBeNull();
		expect(validatePage('page')).toBeNull();
		expect(validatePage([])).toBeNull();
	});

	it('truncates name and label to 64 graphemes', () => {
		const long = '👩🏽‍💻'.repeat(70);
		const out = validatePage(page({ name: long, tiles: [{ id: 'a', uri: tileUri('1'), label: long, addedAt: T }] }))!;
		expect([...new Intl.Segmenter().segment(out.page.name)]).toHaveLength(64);
		expect([...new Intl.Segmenter().segment(out.page.tiles[0].label!)]).toHaveLength(64);
	});

	it('drops an emoji that is not a single grapheme', () => {
		expect(validatePage(page({ emoji: '🏠🏠' }))!.page).not.toHaveProperty('emoji');
		expect(validatePage(page({ emoji: 'ab' }))!.page).not.toHaveProperty('emoji');
		expect(validatePage(page({ emoji: 7 }))!.page).not.toHaveProperty('emoji');
		const tiles = [{ id: 'a', uri: tileUri('1'), emoji: 'xyz', addedAt: T }];
		expect(validatePage(page({ tiles }))!.page.tiles[0]).not.toHaveProperty('emoji');
	});

	it('drops tile refs that are not ing.dasl.masl URIs with a DID authority', () => {
		const tiles = [
			{ id: 'ok', uri: tileUri('1'), addedAt: T },
			{ id: 'handle', uri: 'at://alice.test/ing.dasl.masl/2', addedAt: T },
			{ id: 'wrong-collection', uri: `at://${OTHER}/app.bsky.feed.post/3`, addedAt: T },
			{ id: 'not-uri', uri: 'https://example.com', addedAt: T },
			{ id: 'no-uri', addedAt: T },
			'garbage',
			null
		];
		const out = validatePage(page({ tiles }))!;
		expect(out.page.tiles.map((t) => t.id)).toEqual(['ok']);
		expect(out.dropped).toBe(6);
	});

	it('drops refs with a duplicate id and derives an id for refs missing one', () => {
		const tiles = [
			{ id: 'a', uri: tileUri('1'), addedAt: T },
			{ id: 'a', uri: tileUri('2'), addedAt: T },
			{ uri: tileUri('3'), addedAt: T },
			{ id: '', uri: tileUri('4'), addedAt: T }
		];
		const out = validatePage(page({ tiles }))!;
		expect(out.page.tiles.map((t) => t.id)).toEqual(['a', 'legacy-2', 'legacy-3']);
		expect(out.dropped).toBe(1);
	});

	it('caps at 500 tiles', () => {
		const tiles = Array.from({ length: 520 }, (_, i) => ({ id: `t${i}`, uri: tileUri(`r${i}`), addedAt: T }));
		const out = validatePage(page({ tiles }))!;
		expect(MAX_TILES).toBe(500);
		expect(out.page.tiles).toHaveLength(500);
		expect(out.dropped).toBe(20);
	});

	it('keeps what it does not understand, for a rewrite to put back', () => {
		const handleRef = { id: 'h', uri: 'at://maker.test/ing.dasl.masl/9', addedAt: T };
		const dup = { id: 'a', uri: tileUri('2'), addedAt: T };
		const out = validatePage(page({ note: 'kept', tiles: [{ id: 'a', uri: tileUri('1'), addedAt: T, pinned: true }, handleRef, dup, 42] }))!;
		expect(out.page.tiles.map((t) => t.id)).toEqual(['a']);
		expect(out.keep).toEqual({ fields: { note: 'kept' }, refFields: { a: { pinned: true } }, hiddenRefs: [handleRef, dup, 42] });
		expect(validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), addedAt: T }] }))!.keep).toBeUndefined();
	});

	it('keeps refs past the cap', () => {
		const tiles = Array.from({ length: MAX_TILES + 1 }, (_, i) => ({ id: `t${i}`, uri: tileUri(`${i}`), addedAt: T }));
		expect(validatePage(page({ tiles }))!.keep?.hiddenRefs).toEqual([tiles[MAX_TILES]]);
	});

	it('tolerates wrong types elsewhere: missing tiles, bad dates, bad labels', () => {
		const out = validatePage({ name: 'Odd', tiles: 'nope', createdAt: 5 })!;
		expect(out.page.tiles).toEqual([]);
		expect(out.page.$type).toBe('host.renderg.tessera.page');
		expect(typeof out.page.createdAt).toBe('string');
		expect(typeof out.page.updatedAt).toBe('string');
		const withLabel = validatePage(page({ tiles: [{ id: 'a', uri: tileUri('1'), label: 9, addedAt: 'x' }] }))!;
		expect(withLabel.page.tiles[0]).not.toHaveProperty('label');
		expect(typeof withLabel.page.tiles[0].addedAt).toBe('string');
	});
});

describe('validateGallery', () => {
	const pageUri = (rkey: string, did = OWNER) => `at://${did}/host.renderg.tessera.page/${rkey}`;

	it('keeps only page URIs in the owner repo, deduplicated', () => {
		const out = validateGallery(
			{
				$type: 'host.renderg.tessera.gallery',
				pages: [
					pageUri('3a'),
					pageUri('3b', OTHER),
					pageUri('3a'),
					`at://${OWNER}/host.renderg.tessera.gallery/self`,
					'at://owner.test/host.renderg.tessera.page/3c',
					42,
					pageUri('3d')
				],
				createdAt: T,
				updatedAt: T
			},
			OWNER
		);
		expect(out).toEqual({
			$type: 'host.renderg.tessera.gallery',
			pages: [pageUri('3a'), pageUri('3d')],
			createdAt: T,
			updatedAt: T
		});
	});

	it('returns null for something that is not an object', () => {
		expect(validateGallery(null, OWNER)).toBeNull();
		expect(validateGallery('x', OWNER)).toBeNull();
	});

	it('treats a missing pages array as empty', () => {
		expect(validateGallery({ createdAt: T }, OWNER)!.pages).toEqual([]);
	});
});
