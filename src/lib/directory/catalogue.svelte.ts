/** Every known tile, from the best source available, with search, filters and sort. */
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { SvelteMap } from 'svelte/reactivity';
import { parseAtUri } from '../at/ids';
import type { CatalogueQuery, DirectorySource, DirectoryTile } from './types';

export interface CatalogueCache {
	get<T>(key: string): Promise<T | undefined>;
	set(key: string, value: unknown): Promise<void>;
}

const CACHE_KEY = 'tessera:directory';
const PRIMARY_TIMEOUT_MS = 8000;

const idbCache: CatalogueCache = { get: (k) => idbGet(k), set: (k, v) => idbSet(k, v) };

const newest = (a: DirectoryTile, b: DirectoryTile) => b.createdAt.localeCompare(a.createdAt);
const liked = (a: DirectoryTile, b: DirectoryTile) => b.likeCount - a.likeCount || newest(a, b);

/** 0 for a name match, 1 for handle, 2 for description; -1 for none. */
function rank(tile: DirectoryTile, needle: string): number {
	if (tile.name.toLowerCase().includes(needle)) return 0;
	if ((tile.handle ?? tile.author?.handle ?? '').toLowerCase().includes(needle)) return 1;
	if ((tile.description ?? '').toLowerCase().includes(needle)) return 2;
	return -1;
}

/** How many lookups of unlisted tiles run at once. */
const ENSURE_CONCURRENCY = 4;

export class Catalogue {
	tiles = $state.raw<DirectoryTile[]>([]);
	source = $state<'appmosphere' | 'relay' | 'cache' | 'none'>('none');
	error = $state<string | null>(null);
	#index: { for: DirectoryTile[]; map: Map<string, DirectoryTile> } | null = null;
	/** Tiles looked up one by one because the feed doesn't list them. */
	#extra = new SvelteMap<string, DirectoryTile>();
	#asked = new Map<string, Promise<void>>();

	constructor(
		private primary: DirectorySource,
		private fallback: DirectorySource,
		private cache: CatalogueCache = idbCache
	) {}

	/** Shows the cached copy straight away (stale-while-revalidate); true if there was one. */
	async hydrate(): Promise<boolean> {
		const cached = await this.cache.get<DirectoryTile[]>(CACHE_KEY).catch(() => undefined);
		if (!cached?.length || this.source !== 'none') return false;
		this.tiles = cached;
		this.source = 'cache';
		return true;
	}

	async refresh(): Promise<void> {
		const controller = new AbortController();
		const timer = setTimeout(
			() => controller.abort(new DOMException('appmosphe.re took too long', 'TimeoutError')),
			PRIMARY_TIMEOUT_MS
		);
		try {
			this.#take(await this.primary.all(controller.signal), 'appmosphere');
			return;
		} catch {
			/* fall through to the relay */
		} finally {
			clearTimeout(timer);
		}
		try {
			this.#take(await this.fallback.all(), 'relay');
			return;
		} catch {
			/* fall through to the cache */
		}
		const cached = await this.cache.get<DirectoryTile[]>(CACHE_KEY).catch(() => undefined);
		if (cached?.length) {
			this.tiles = cached;
			this.source = 'cache';
			this.error = null;
		} else if (this.tiles.length === 0) {
			this.error = 'The directory is unavailable right now.';
		}
	}

	#take(tiles: DirectoryTile[], source: 'appmosphere' | 'relay') {
		this.tiles = tiles;
		this.source = source;
		this.error = null;
		void this.cache.set(CACHE_KEY, tiles).catch(() => {});
	}

	async get(actor: string, rkey: string): Promise<DirectoryTile | null> {
		try {
			const hit = await this.primary.get(actor, rkey);
			if (hit) return hit;
		} catch {
			/* try the fallback */
		}
		return this.fallback.get(actor, rkey);
	}

	/** A known tile by its at:// URI (reactive: reads `tiles`). */
	byUri(uri: string): DirectoryTile | undefined {
		const tiles = this.tiles;
		if (this.#index?.for !== tiles) this.#index = { for: tiles, map: new Map(tiles.map((t) => [t.uri, t])) };
		return this.#index.map.get(uri) ?? this.#extra.get(uri);
	}

	#running = 0;
	#waiting: (() => void)[] = [];

	/** Runs `job` once fewer than ENSURE_CONCURRENCY lookups are running: a gallery of 500 unlisted tiles asks a few at a time. */
	async #limited<T>(job: () => Promise<T>): Promise<T> {
		if (this.#running < ENSURE_CONCURRENCY) this.#running++;
		// Wait for a slot, which a finishing job hands straight over (so a newcomer can't take it first).
		else await new Promise<void>((go) => this.#waiting.push(go));
		try {
			return await job();
		} finally {
			const next = this.#waiting.shift();
			if (next) next();
			else this.#running--;
		}
	}

	/** A tile found another way (a pasted link, an upload): known from now on, unless the feed lists it already. */
	know(tile: DirectoryTile): void {
		if (!this.#extra.has(tile.uri) && this.byUri(tile.uri)) return;
		this.#extra.set(tile.uri, tile);
	}

	/** Makes sure a tile the feed doesn't list is known, if its record can be read; asks once per session. */
	ensure(uri: string): Promise<void> {
		if (this.byUri(uri)) return Promise.resolve();
		let pending = this.#asked.get(uri);
		if (!pending) {
			const parts = parseAtUri(uri);
			pending = parts
				? this.#limited(() => this.get(parts.did, parts.rkey)).then(
						(found) => {
							if (found) this.#extra.set(uri, found);
						},
						() => {}
					)
				: Promise.resolve();
			this.#asked.set(uri, pending);
		}
		return pending;
	}

	query(q: CatalogueQuery): DirectoryTile[] {
		let list = this.tiles;
		if (q.category) list = list.filter((t) => t.categories.includes(q.category!));
		if (q.author) {
			const a = q.author.toLowerCase();
			list = list.filter((t) => t.did === q.author || t.handle?.toLowerCase() === a || t.author?.handle?.toLowerCase() === a);
		}
		const sorter = q.sort === 'liked' ? liked : newest;
		const needle = q.text?.trim().toLowerCase();
		if (!needle) return [...list].sort(sorter);
		return list
			.map((t) => ({ t, r: rank(t, needle) }))
			.filter((x) => x.r >= 0)
			.sort((a, b) => a.r - b.r || sorter(a.t, b.t))
			.map((x) => x.t);
	}

	categories(): { name: string; count: number }[] {
		const counts = new Map<string, number>();
		for (const t of this.tiles) for (const c of t.categories) counts.set(c, (counts.get(c) ?? 0) + 1);
		return [...counts.entries()]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	}
}
