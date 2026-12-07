/**
 * Tessera's record schemas and their validation. Every record read — including
 * other people's public galleries — passes through here before it is rendered.
 * Invalid parts are dropped, never crashed on.
 */
import { NSID_GALLERY, NSID_PAGE, NSID_TILE, isDid, parseAtUri } from '../at/ids';
import { graphemeCount, truncateGraphemes } from '../util/graphemes';

export const MAX_NAME = 64;
export const MAX_TILES = 500;
export const MAX_PAGES = 200;
const EPOCH = '1970-01-01T00:00:00.000Z';

/**
 * A tile's height on its card (issue #7). Fill (the default, written as no value) offers it the card's height;
 * Actual size runs it at its declared size.
 */
export const TILE_VIEWS = ['fill', 'actual'] as const;
export type TileView = (typeof TILE_VIEWS)[number];

/**
 * A card's width (issue #7). For a tile that declares a size: Full width, or Snap (its declared width, the
 * default). For one that doesn't: Full width (the default), Landscape (4:3) or Portrait (3:4).
 */
export const CARD_WIDTHS = ['full', 'snap', 'landscape', 'portrait'] as const;
export type CardWidth = (typeof CARD_WIDTHS)[number];

export interface TileRefRecord {
	id: string;
	uri: string;
	label?: string;
	emoji?: string;
	view?: TileView;
	cardWidth?: CardWidth;
	addedAt: string;
}

export interface PageRecord {
	$type: typeof NSID_PAGE;
	name: string;
	emoji?: string;
	tiles: TileRefRecord[];
	createdAt: string;
	updatedAt: string;
}

/**
 * What Tessera didn't understand in a page record, kept so a rewrite puts it back: §7 says invalid
 * parts are skipped for rendering, never deleted. Another tool, or a newer Tessera, may know them.
 */
export interface PageKeep {
	/** Top-level fields Tessera doesn't know. */
	fields: Record<string, unknown>;
	/** Fields Tessera doesn't know on each ref it shows, by ref id. */
	refFields: Record<string, Record<string, unknown>>;
	/** Refs it doesn't show (past the cap, a handle authority, a repeated id, not a ref), as they were. */
	hiddenRefs: unknown[];
}

const PAGE_KEYS = new Set(['$type', 'name', 'emoji', 'tiles', 'createdAt', 'updatedAt']);
const REF_KEYS = new Set(['id', 'uri', 'label', 'emoji', 'view', 'cardWidth', 'addedAt']);

function unknownFields(v: Record<string, unknown>, known: Set<string>): Record<string, unknown> | undefined {
	const out = Object.fromEntries(Object.entries(v).filter(([k]) => !known.has(k)));
	return Object.keys(out).length ? out : undefined;
}

export interface GalleryRecord {
	$type: typeof NSID_GALLERY;
	pages: string[];
	createdAt: string;
	updatedAt: string;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

function datetime(v: unknown): string {
	return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : EPOCH;
}

/** A name or label: a string, cut to 64 graphemes. */
export function cleanName(v: unknown): string | undefined {
	return typeof v === 'string' ? truncateGraphemes(v, MAX_NAME) : undefined;
}

/** An emoji: exactly one grapheme, or nothing. */
export function cleanEmoji(v: unknown): string | undefined {
	return typeof v === 'string' && graphemeCount(v) === 1 ? v : undefined;
}

/** A view Tessera knows, or nothing. */
export function cleanView(v: unknown): TileView | undefined {
	return TILE_VIEWS.find((view) => view === v);
}

/** A card width Tessera knows, or nothing. */
export function cleanCardWidth(v: unknown): CardWidth | undefined {
	return CARD_WIDTHS.find((width) => width === v);
}

/** True for at://<did>/ing.dasl.masl/<rkey> — a DID authority, never a handle. */
export function isTileUri(v: unknown): v is string {
	if (typeof v !== 'string') return false;
	const parts = parseAtUri(v);
	return !!parts && isDid(parts.did) && parts.collection === NSID_TILE;
}

export function validatePage(v: unknown): { page: PageRecord; dropped: number; keep?: PageKeep } | null {
	if (!isObject(v) || typeof v.name !== 'string') return null;

	const raw = Array.isArray(v.tiles) ? v.tiles : [];
	const seen = new Set<string>();
	const tiles: TileRefRecord[] = [];
	const refFields: Record<string, Record<string, unknown>> = {};
	const hiddenRefs: unknown[] = [];
	let dropped = 0;

	raw.forEach((entry, index) => {
		if (!isObject(entry) || !isTileUri(entry.uri)) {
			dropped++;
			hiddenRefs.push(entry);
			return;
		}
		const id = typeof entry.id === 'string' && entry.id.length > 0 ? entry.id : `legacy-${index}`;
		if (seen.has(id) || tiles.length >= MAX_TILES) {
			dropped++;
			hiddenRefs.push(entry);
			return;
		}
		seen.add(id);
		// A view or width from a newer Tessera is kept to write back; the tile shows at its default meanwhile.
		const view = cleanView(entry.view);
		const cardWidth = cleanCardWidth(entry.cardWidth);
		const strange = {
			...(view === undefined && typeof entry.view === 'string' ? { view: entry.view } : {}),
			...(cardWidth === undefined && typeof entry.cardWidth === 'string' ? { cardWidth: entry.cardWidth } : {})
		};
		const extra = unknownFields(entry, REF_KEYS);
		if (extra || Object.keys(strange).length) refFields[id] = { ...extra, ...strange };
		const ref: TileRefRecord = { id, uri: entry.uri, addedAt: datetime(entry.addedAt) };
		const label = cleanName(entry.label);
		if (label !== undefined) ref.label = label;
		const emoji = cleanEmoji(entry.emoji);
		if (emoji !== undefined) ref.emoji = emoji;
		if (view !== undefined) ref.view = view;
		if (cardWidth !== undefined) ref.cardWidth = cardWidth;
		tiles.push(ref);
	});

	const page: PageRecord = {
		$type: NSID_PAGE,
		name: truncateGraphemes(v.name, MAX_NAME),
		tiles,
		createdAt: datetime(v.createdAt),
		updatedAt: datetime(v.updatedAt)
	};
	const emoji = cleanEmoji(v.emoji);
	if (emoji !== undefined) page.emoji = emoji;
	// Keep key order stable ($type, name, emoji, tiles, …) for equality in tests and diffs.
	const ordered: PageRecord = emoji !== undefined ? { $type: page.$type, name: page.name, emoji, tiles, createdAt: page.createdAt, updatedAt: page.updatedAt } : page;
	const fields = unknownFields(v, PAGE_KEYS);
	if (!fields && !hiddenRefs.length && !Object.keys(refFields).length) return { page: ordered, dropped };
	return { page: ordered, dropped, keep: { fields: fields ?? {}, refFields, hiddenRefs } };
}

export function validateGallery(v: unknown, ownerDid: string): GalleryRecord | null {
	if (!isObject(v)) return null;
	const raw = Array.isArray(v.pages) ? v.pages : [];
	const pages: string[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'string') continue;
		const parts = parseAtUri(entry);
		if (!parts || parts.did !== ownerDid || parts.collection !== NSID_PAGE) continue;
		if (pages.includes(entry) || pages.length >= MAX_PAGES) continue;
		pages.push(entry);
	}
	return { $type: NSID_GALLERY, pages, createdAt: datetime(v.createdAt), updatedAt: datetime(v.updatedAt) };
}
