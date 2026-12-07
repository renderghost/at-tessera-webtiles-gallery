/** Turns a change to the gallery into the repo writes that persist it. */
import type { RepoWrite } from '../at/repo';
import { NSID_GALLERY, NSID_PAGE, formatAtUri } from '../at/ids';
import type { Gallery, Page } from './model';
import type { GalleryRecord, PageRecord, TileRefRecord } from './schema';

export const GALLERY_RKEY = 'self';

/** Pages that exist (prev) or should exist (next) in the repo: a draft is written only once it has a tile. */
const existing = (g: Gallery) => g.pages.filter((p) => !p.draft);
const wanted = (g: Gallery) => g.pages.filter((p) => !p.draft || p.tiles.length > 0);

/** The record for a page: what Tessera knows, over what it kept and didn't understand. */
export function pageRecord(p: Page): PageRecord {
	const tiles = p.tiles.map((t) => {
		const ref: TileRefRecord = { ...t.extra, id: t.id, uri: t.uri, addedAt: t.addedAt };
		if (t.label !== undefined) ref.label = t.label;
		if (t.emoji !== undefined) ref.emoji = t.emoji;
		if (t.view !== undefined) ref.view = t.view;
		if (t.cardWidth !== undefined) ref.cardWidth = t.cardWidth;
		return ref;
	});
	// Refs the view hides go back after the ones it shows: written as they were read.
	if (p.keep?.hiddenRefs.length) tiles.push(...(p.keep.hiddenRefs as TileRefRecord[]));
	const record: PageRecord = { ...p.keep?.fields, $type: NSID_PAGE, name: p.name, tiles, createdAt: p.createdAt, updatedAt: p.updatedAt };
	if (p.emoji !== undefined) record.emoji = p.emoji;
	return record;
}

export function pageUri(did: string, rkey: string): string {
	return formatAtUri({ did, collection: NSID_PAGE, rkey });
}

/** Content equality, ignoring updatedAt. */
function samePage(a: Page, b: Page): boolean {
	return JSON.stringify({ ...pageRecord(a), updatedAt: '' }) === JSON.stringify({ ...pageRecord(b), updatedAt: '' });
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function diffWrites(prev: Gallery, next: Gallery, now: string): RepoWrite[] {
	const before = new Map(existing(prev).map((p) => [p.rkey, p]));
	const after = wanted(next);
	const afterKeys = new Set(after.map((p) => p.rkey));
	const writes: RepoWrite[] = [];

	for (const page of after) {
		const old = before.get(page.rkey);
		if (old && samePage(old, page)) continue;
		const stamped = old && page.updatedAt === old.updatedAt ? { ...page, updatedAt: now } : page;
		writes.push({
			action: old ? 'update' : 'create',
			collection: NSID_PAGE,
			rkey: page.rkey,
			value: pageRecord(stamped)
		});
	}
	for (const page of before.values()) {
		if (!afterKeys.has(page.rkey)) writes.push({ action: 'delete', collection: NSID_PAGE, rkey: page.rkey });
	}

	const order = after.map((p) => pageUri(next.did, p.rkey));
	const recorded = prev.recordOrder ?? existing(prev).map((p) => pageUri(prev.did, p.rkey));
	const galleryExists = prev.galleryCid !== undefined;
	const orderChanged = !sameList(order, recorded);
	if ((galleryExists && orderChanged) || (!galleryExists && (writes.length > 0 || orderChanged) && order.length > 0)) {
		const value: GalleryRecord = {
			$type: NSID_GALLERY,
			pages: order,
			createdAt: next.galleryCreatedAt ?? prev.galleryCreatedAt ?? now,
			updatedAt: now
		};
		writes.push({ action: galleryExists ? 'update' : 'create', collection: NSID_GALLERY, rkey: GALLERY_RKEY, value });
	}
	return writes;
}

/** A single create or update goes through putRecord (with swapRecord); anything else is one applyWrites. */
export function writeStrategy(writes: RepoWrite[]): 'put' | 'apply' {
	return writes.length === 1 && writes[0].action !== 'delete' ? 'put' : 'apply';
}
