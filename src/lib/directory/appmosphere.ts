/** appmosphe.re: the primary directory of published tiles. */
import { config } from '../config';
import { isTileUri } from '../gallery/schema';
import type { DirectorySource, DirectoryTile } from './types';

const MAX_PAGES = 30;

/** "1600x900" → { width: 1600, height: 900 }; the first valid pair wins. */
export function parseSizes(sizes: unknown): { width?: number; height?: number } {
	if (typeof sizes !== 'string') return {};
	for (const part of sizes.split(/\s+/)) {
		const m = /^(\d+)x(\d+)$/i.exec(part);
		if (m && +m[1] > 0 && +m[2] > 0) return { width: +m[1], height: +m[2] };
	}
	return {};
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** One feed item → DirectoryTile, or null when it lacks what a tile needs. */
export function mapAppmosphereTile(raw: unknown): DirectoryTile | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const t = raw as Record<string, unknown>;
	if (!isTileUri(t.uri) || typeof t.did !== 'string' || typeof t.rkey !== 'string') return null;

	const screenshots = Array.isArray(t.screenshots)
		? t.screenshots.flatMap((s) => {
				const url = str((s as Record<string, unknown>)?.url);
				return url ? [{ url, ...parseSizes((s as Record<string, unknown>).sizes) }] : [];
			})
		: [];
	const sizingRaw = t.sizing as Record<string, unknown> | null | undefined;
	const sizing =
		sizingRaw && typeof sizingRaw === 'object'
			? Object.fromEntries(Object.entries(sizingRaw).filter(([, v]) => v !== null && v !== undefined))
			: undefined;
	const authorRaw = t.author as Record<string, unknown> | null | undefined;

	const tile: DirectoryTile = {
		uri: t.uri,
		did: t.did,
		rkey: t.rkey,
		handle: str(t.handle),
		name: str(t.name) ?? 'Untitled tile',
		description: str(t.description),
		categories: Array.isArray(t.categories) ? t.categories.filter((c): c is string => typeof c === 'string') : [],
		iconUrl: str(t.icon),
		screenshots,
		sizing: sizing && Object.keys(sizing).length > 0 ? sizing : undefined,
		themeColor: str(t.themeColor),
		backgroundColor: str(t.backgroundColor),
		likeCount: num(t.likeCount) ?? 0,
		createdAt: str(t.createdAt) ?? str(t.indexedAt) ?? new Date(0).toISOString(),
		manifestCid: str(t.manifestCid),
		author:
			authorRaw && typeof authorRaw.did === 'string'
				? {
						did: authorRaw.did,
						handle: str(authorRaw.handle),
						displayName: str(authorRaw.displayName),
						avatar: str(authorRaw.avatar)
					}
				: undefined
	};
	// Leave optional keys out rather than undefined, so records compare and cache cleanly.
	for (const key of Object.keys(tile) as (keyof DirectoryTile)[]) if (tile[key] === undefined) delete tile[key];
	if (tile.author) for (const key of Object.keys(tile.author) as (keyof NonNullable<DirectoryTile['author']>)[]) if (tile.author[key] === undefined) delete tile.author[key];
	return tile;
}

async function getJson(fetchFn: typeof fetch, url: URL, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
	const res = await fetchFn(url, { signal, headers: { accept: 'application/json' } });
	const body = await res.json().catch(() => null);
	return { status: res.status, body };
}

export function appmosphereSource(fetchFn: typeof fetch = (...a) => fetch(...a)): DirectorySource {
	const base = config.appmosphereUrl;
	return {
		name: 'appmosphere',
		async all(signal) {
			const out: DirectoryTile[] = [];
			const seen = new Set<string>();
			let cursor: string | null = null;
			for (let page = 0; page < MAX_PAGES; page++) {
				const url = new URL('/api/feed', base);
				url.searchParams.set('limit', '100');
				if (cursor) url.searchParams.set('cursor', cursor);
				const { status, body } = await getJson(fetchFn, url, signal);
				if (status !== 200 || typeof body !== 'object' || body === null) {
					throw new Error(`appmosphe.re feed failed (${status})`);
				}
				const { tiles, cursor: next } = body as { tiles?: unknown[]; cursor?: string | null };
				for (const raw of tiles ?? []) {
					const tile = mapAppmosphereTile(raw);
					if (tile && !seen.has(tile.uri)) {
						seen.add(tile.uri);
						out.push(tile);
					}
				}
				if (!next || next === cursor || !tiles?.length) break;
				cursor = next;
			}
			return out;
		},
		async get(actor, rkey) {
			const url = new URL(`/api/tiles/${encodeURIComponent(actor)}/${encodeURIComponent(rkey)}`, base);
			const { status, body } = await getJson(fetchFn, url);
			if (status === 404) return null;
			if (status !== 200) throw new Error(`appmosphe.re lookup failed (${status})`);
			return mapAppmosphereTile(body);
		}
	};
}

/** Asks appmosphe.re to index an account now, so a new tile is listed within seconds. Best effort. */
export async function requestIndex(did: string, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<void> {
	try {
		await fetchFn(`${config.appmosphereUrl}/api/index`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ actor: did })
		});
	} catch {
		/* indexing is a courtesy; the crawler will find it anyway */
	}
}
