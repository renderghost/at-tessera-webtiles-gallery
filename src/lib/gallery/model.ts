/** The in-memory gallery: pages in order, each with its tiles in order. */
import { parseAtUri } from '../at/ids';
import type { RecordOf } from '../at/repo';
import type { CardWidth, GalleryRecord, PageKeep, PageRecord, TileView } from './schema';

export interface TileEntry {
	id: string;
	uri: string;
	label?: string;
	emoji?: string;
	/** Its height on its card; absent means Fill. */
	view?: TileView;
	/** Its card's width; absent means the default for its kind (Snap with a declared size, else Full width). */
	cardWidth?: CardWidth;
	addedAt: string;
	/** Fields of the ref Tessera doesn't know: they travel with the tile and are written back. */
	extra?: Record<string, unknown>;
}

export interface Page {
	rkey: string;
	name: string;
	emoji?: string;
	tiles: TileEntry[];
	createdAt: string;
	updatedAt: string;
	/** CID of the record as last read or written; absent until the page exists in the repo. */
	cid?: string;
	/** A Home page made locally (first run, or after deleting the last page): not written until it gets a tile. */
	draft?: boolean;
	/** What the record held that Tessera doesn't show: written back with every rewrite. */
	keep?: Pick<PageKeep, 'fields' | 'hiddenRefs'>;
}

/** A validated page record, with what validation set aside. */
export type PageInput = RecordOf<PageRecord> & { keep?: PageKeep };

export interface Gallery {
	did: string;
	pages: Page[];
	galleryCid?: string;
	galleryCreatedAt?: string;
	/** The page order as the gallery record holds it, including entries the view dropped (repair writes them out). */
	recordOrder?: string[];
	/** True once anything has been written: the first-write confirmation is skipped. */
	persisted: boolean;
}

export const HOME_NAME = 'Home';

export function homePage(rkey: string, now: string): Page {
	return { rkey, name: HOME_NAME, tiles: [], createdAt: now, updatedAt: now, draft: true };
}

export function emptyGallery(did: string, homeRkey: string, now: string): Gallery {
	return { did, persisted: false, pages: [homePage(homeRkey, now)] };
}

function toPage(record: PageInput): Page | null {
	const rkey = parseAtUri(record.uri)?.rkey;
	if (!rkey) return null;
	const v = record.value;
	const keep = record.keep;
	const page: Page = {
		rkey,
		name: v.name,
		tiles: v.tiles.map((t) => (keep?.refFields[t.id] ? { ...t, extra: keep.refFields[t.id] } : { ...t })),
		createdAt: v.createdAt,
		updatedAt: v.updatedAt,
		cid: record.cid
	};
	if (v.emoji !== undefined) page.emoji = v.emoji;
	if (keep && (Object.keys(keep.fields).length || keep.hiddenRefs.length)) page.keep = { fields: keep.fields, hiddenRefs: keep.hiddenRefs };
	return page;
}

/**
 * Builds the view from validated records, repairing as §7 says: pages the order omits are
 * appended by creation time, and entries for pages that no longer exist are dropped.
 */
export function buildGallery(
	did: string,
	gallery: RecordOf<GalleryRecord> | null,
	pages: PageInput[],
	fallbackHomeRkey: string,
	now: string
): Gallery {
	const byRkey = new Map<string, Page>();
	for (const record of pages) {
		const page = toPage(record);
		if (page && !byRkey.has(page.rkey)) byRkey.set(page.rkey, page);
	}

	const ordered: Page[] = [];
	for (const uri of gallery?.value.pages ?? []) {
		const rkey = parseAtUri(uri)?.rkey;
		const page = rkey ? byRkey.get(rkey) : undefined;
		if (page && !ordered.includes(page)) ordered.push(page);
	}
	const unlisted = [...byRkey.values()]
		.filter((p) => !ordered.includes(p))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.rkey.localeCompare(b.rkey));
	ordered.push(...unlisted);

	const base: Gallery =
		ordered.length > 0 ? { did, pages: ordered, persisted: true } : emptyGallery(did, fallbackHomeRkey, now);
	if (gallery) {
		base.persisted = true;
		base.galleryCid = gallery.cid;
		base.galleryCreatedAt = gallery.value.createdAt;
		base.recordOrder = [...gallery.value.pages];
	}
	return base;
}
