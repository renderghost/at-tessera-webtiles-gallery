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

export interface TileRefRecord {
	id: string;
	uri: string;
	label?: string;
	emoji?: string;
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

/** True for at://<did>/ing.dasl.masl/<rkey> — a DID authority, never a handle. */
export function isTileUri(v: unknown): v is string {
	if (typeof v !== 'string') return false;
	const parts = parseAtUri(v);
	return !!parts && isDid(parts.did) && parts.collection === NSID_TILE;
}

export function validatePage(v: unknown): { page: PageRecord; dropped: number } | null {
	if (!isObject(v) || typeof v.name !== 'string') return null;

	const raw = Array.isArray(v.tiles) ? v.tiles : [];
	const seen = new Set<string>();
	const tiles: TileRefRecord[] = [];
	let dropped = 0;

	raw.forEach((entry, index) => {
		if (!isObject(entry) || !isTileUri(entry.uri)) {
			dropped++;
			return;
		}
		const id = typeof entry.id === 'string' && entry.id.length > 0 ? entry.id : `legacy-${index}`;
		if (seen.has(id) || tiles.length >= MAX_TILES) {
			dropped++;
			return;
		}
		seen.add(id);
		const ref: TileRefRecord = { id, uri: entry.uri, addedAt: datetime(entry.addedAt) };
		const label = cleanName(entry.label);
		if (label !== undefined) ref.label = label;
		const emoji = cleanEmoji(entry.emoji);
		if (emoji !== undefined) ref.emoji = emoji;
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
	return { page: ordered, dropped };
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
