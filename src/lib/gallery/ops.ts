/** Pure gallery operations. Each returns a new gallery (or the same one, when nothing changes). */
import { MAX_TILES, cleanEmoji, cleanName, type CardWidth, type TileView } from './schema';
import type { Gallery, Page, TileEntry } from './model';

export type GalleryOp = (g: Gallery) => Gallery;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

export function pageOf(g: Gallery, rkey: string): Page | undefined {
	return g.pages.find((p) => p.rkey === rkey);
}

export function pagesContaining(g: Gallery, uri: string): Page[] {
	return g.pages.filter((p) => p.tiles.some((t) => t.uri === uri));
}

/** Replaces one page via `fn`; returns `g` itself when the page is missing or `fn` changes nothing. */
function withPage(g: Gallery, rkey: string, fn: (p: Page) => Page): Gallery {
	const index = g.pages.findIndex((p) => p.rkey === rkey);
	if (index < 0) return g;
	const next = fn(g.pages[index]);
	if (next === g.pages[index]) return g;
	const pages = g.pages.slice();
	pages[index] = next;
	return { ...g, pages };
}

function withTile(g: Gallery, rkey: string, id: string, fn: (t: TileEntry) => TileEntry): Gallery {
	return withPage(g, rkey, (p) => {
		const index = p.tiles.findIndex((t) => t.id === id);
		if (index < 0) return p;
		const next = fn(p.tiles[index]);
		if (next === p.tiles[index]) return p;
		const tiles = p.tiles.slice();
		tiles[index] = next;
		return { ...p, tiles };
	});
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
	const out = items.slice();
	const [item] = out.splice(from, 1);
	out.splice(to, 0, item);
	return out;
}

/** Sets or removes an optional key, returning the same object when unchanged. */
function setOptional<T extends object, K extends keyof T>(obj: T, key: K, value: T[K] | undefined): T {
	if (obj[key] === value) return obj;
	const out = { ...obj };
	if (value === undefined) delete out[key];
	else out[key] = value;
	return out;
}

export const addTile =
	(pageRkey: string, entry: TileEntry): GalleryOp =>
	(g) =>
		withPage(g, pageRkey, (p) =>
			p.tiles.length >= MAX_TILES || p.tiles.some((t) => t.uri === entry.uri) ? p : { ...p, tiles: [...p.tiles, entry] }
		);

export const removeTile =
	(pageRkey: string, entryId: string): GalleryOp =>
	(g) =>
		withPage(g, pageRkey, (p) =>
			p.tiles.some((t) => t.id === entryId) ? { ...p, tiles: p.tiles.filter((t) => t.id !== entryId) } : p
		);

export const moveTile =
	(pageRkey: string, entryId: string, toIndex: number): GalleryOp =>
	(g) =>
		withPage(g, pageRkey, (p) => {
			const from = p.tiles.findIndex((t) => t.id === entryId);
			if (from < 0) return p;
			const to = clamp(Math.trunc(toIndex) || 0, 0, p.tiles.length - 1);
			return from === to ? p : { ...p, tiles: moveItem(p.tiles, from, to) };
		});

export const renameTile =
	(pageRkey: string, entryId: string, label: string | undefined): GalleryOp =>
	(g) => {
		const clean = label === undefined ? undefined : cleanName(label.trim()) || undefined;
		return withTile(g, pageRkey, entryId, (t) => setOptional(t, 'label', clean));
	};

export const setTileEmoji =
	(pageRkey: string, entryId: string, emoji: string | undefined): GalleryOp =>
	(g) => {
		if (emoji !== undefined && cleanEmoji(emoji) === undefined) return g;
		return withTile(g, pageRkey, entryId, (t) => setOptional(t, 'emoji', emoji));
	};

/** Sets a choice of the owner's, and drops a value of that field Tessera didn't know: the choice replaces it. */
function choose<K extends 'view' | 'cardWidth'>(t: TileEntry, key: K, value: TileEntry[K] | undefined): TileEntry {
	const next = setOptional(t, key, value);
	if (!t.extra || !(key in t.extra)) return next;
	const { [key]: _gone, ...rest } = t.extra;
	const out = { ...next };
	if (Object.keys(rest).length) out.extra = rest;
	else delete out.extra;
	return out;
}

/** Saves a tile's height on its card. Fill is the default, so it's saved as no view at all. */
export const setTileView =
	(pageRkey: string, entryId: string, view: TileView | undefined): GalleryOp =>
	(g) =>
		withTile(g, pageRkey, entryId, (t) => choose(t, 'view', view === 'fill' ? undefined : view));

/** Saves a card's width; `undefined` is the default for the tile's kind, saved as no width at all. */
export const setTileCardWidth =
	(pageRkey: string, entryId: string, width: CardWidth | undefined): GalleryOp =>
	(g) =>
		withTile(g, pageRkey, entryId, (t) => choose(t, 'cardWidth', width));

/** Moves an entry to the end of another page; blocked (returns `g`) when the target already has the tile or is full. */
export const moveTileToPage =
	(fromRkey: string, entryId: string, toRkey: string): GalleryOp =>
	(g) => {
		if (fromRkey === toRkey) return g;
		const from = pageOf(g, fromRkey);
		const to = pageOf(g, toRkey);
		const entry = from?.tiles.find((t) => t.id === entryId);
		if (!from || !to || !entry || to.tiles.length >= MAX_TILES || to.tiles.some((t) => t.uri === entry.uri)) return g;
		return addTile(toRkey, entry)(removeTile(fromRkey, entryId)(g));
	};

export const addPage =
	(page: Page, atIndex?: number): GalleryOp =>
	(g) => {
		if (pageOf(g, page.rkey)) return g;
		// A draft (the first-run Home) is kept once there's another page beside it: it's part of the gallery now.
		const pages = g.pages.map((p) => {
			if (!p.draft) return p;
			const { draft: _draft, ...kept } = p;
			return kept;
		});
		pages.splice(atIndex === undefined ? pages.length : clamp(atIndex, 0, pages.length), 0, page);
		return { ...g, pages };
	};

export const renamePage =
	(rkey: string, name: string): GalleryOp =>
	(g) => {
		const clean = cleanName(name.trim());
		if (!clean) return g;
		return withPage(g, rkey, (p) => (p.name === clean ? p : { ...p, name: clean }));
	};

export const setPageEmoji =
	(rkey: string, emoji: string | undefined): GalleryOp =>
	(g) => {
		if (emoji !== undefined && cleanEmoji(emoji) === undefined) return g;
		return withPage(g, rkey, (p) => setOptional(p, 'emoji', emoji));
	};

export const movePage =
	(rkey: string, toIndex: number): GalleryOp =>
	(g) => {
		const from = g.pages.findIndex((p) => p.rkey === rkey);
		if (from < 0) return g;
		const to = clamp(Math.trunc(toIndex) || 0, 0, g.pages.length - 1);
		return from === to ? g : { ...g, pages: moveItem(g.pages, from, to) };
	};

/** Deletes a page. When it was the last one, `newHome` (an unsaved Home) takes its place. */
export const deletePage =
	(rkey: string, newHome?: Page): GalleryOp =>
	(g) => {
		if (!pageOf(g, rkey)) return g;
		const pages = g.pages.filter((p) => p.rkey !== rkey);
		if (pages.length === 0 && newHome) pages.push(newHome);
		return { ...g, pages };
	};

/** Stamps `updatedAt` on every page that is not the very object it was in `before`. */
export const touch =
	(now: string, before: Gallery): GalleryOp =>
	(g) => {
		const old = new Map(before.pages.map((p) => [p.rkey, p]));
		let changed = false;
		const pages = g.pages.map((p) => {
			const prev = old.get(p.rkey);
			if (prev === p || (prev === undefined && p.updatedAt === now)) return p;
			changed = true;
			return { ...p, updatedAt: now };
		});
		return changed ? { ...g, pages } : g;
	};
