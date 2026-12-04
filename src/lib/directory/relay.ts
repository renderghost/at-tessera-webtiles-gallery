/** Fallback directory: crawl the relay for repos with tiles, then read each PDS. */
import { Client, simpleFetchHandler } from '@atcute/client';
import type {} from '@atcute/atproto';
import type { StoredMasl } from '@dasl/tile-lexicon';
import { pdsDestination } from '../at/destinations';
import { NSID_TILE, isDid, parseAtUri } from '../at/ids';
import { resolveActor, type Actor } from '../at/identity';
import { config } from '../config';
import { parseSizes } from './appmosphere';
import type { DirectorySource, DirectoryTile } from './types';

const MAX_REPOS = 200;
const CONCURRENCY = 6;

type Resolve = (actor: string) => Promise<Actor>;

interface MaslRecord {
	cid?: string;
	createdAt?: string;
	tile?: StoredMasl;
}

function blobUrl(pds: string, did: string, cid: string): string {
	return `${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${cid}`;
}

function resourceCid(tile: StoredMasl, src: string): string | undefined {
	const path = src.startsWith('/') ? src : `/${src}`;
	const entry = tile.resources?.[path] ?? tile.resources?.[src];
	const ref = entry?.src as { ref?: { $link?: string }; $link?: string } | undefined;
	return ref?.ref?.$link ?? ref?.$link;
}

/** A published ing.dasl.masl record → DirectoryTile, with blob URLs on the author's PDS. */
export function mapMaslRecord(
	record: { uri: string; value: unknown },
	actor: Pick<Actor, 'did' | 'handle' | 'pds'>
): DirectoryTile | null {
	const parts = parseAtUri(record.uri);
	const value = record.value as MaslRecord;
	const tile = value?.tile;
	if (!parts || parts.collection !== NSID_TILE || !tile || typeof tile !== 'object' || typeof tile.resources !== 'object') {
		return null;
	}
	const did = actor.did;
	const icon = Array.isArray(tile.icons) ? tile.icons.find((i) => typeof i?.src === 'string') : undefined;
	const iconCid = icon ? resourceCid(tile, icon.src) : undefined;
	const screenshots = (Array.isArray(tile.screenshots) ? tile.screenshots : []).flatMap((s) => {
		const cid = typeof s?.src === 'string' ? resourceCid(tile, s.src) : undefined;
		return cid ? [{ url: blobUrl(actor.pds, did, cid), ...parseSizes(s.sizes) }] : [];
	});

	const opt = <K extends string, V>(key: K, value: V | undefined | null | false) =>
		value ? ({ [key]: value } as Record<K, V>) : {};
	return {
		uri: `at://${did}/${NSID_TILE}/${parts.rkey}`,
		did,
		rkey: parts.rkey,
		...opt('handle', actor.handle),
		name: typeof tile.name === 'string' && tile.name ? tile.name : 'Untitled tile',
		...opt('description', typeof tile.description === 'string' && tile.description),
		categories: Array.isArray(tile.categories) ? tile.categories.filter((c) => typeof c === 'string') : [],
		...opt('iconUrl', iconCid && blobUrl(actor.pds, did, iconCid)),
		screenshots,
		...opt('sizing', tile.sizing && typeof tile.sizing === 'object' && tile.sizing),
		...opt('themeColor', typeof tile.theme_color === 'string' && tile.theme_color),
		...opt('backgroundColor', typeof tile.background_color === 'string' && tile.background_color),
		likeCount: 0,
		createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
		...opt('manifestCid', typeof value.cid === 'string' && value.cid),
		author: actor.handle ? { did, handle: actor.handle } : { did }
	};
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let next = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (next < items.length) {
			const i = next++;
			results[i] = await fn(items[i]);
		}
	});
	await Promise.all(workers);
	return results;
}

export function relaySource(
	fetchFn: typeof fetch = (...a) => fetch(...a),
	resolve: Resolve = (actor) => resolveActor(actor)
): DirectorySource {
	const rpcFor = (service: string) =>
		new Client({ handler: simpleFetchHandler({ service, fetch: (...a) => fetchFn(...a) }) });

	async function listTiles(actor: Actor, signal?: AbortSignal): Promise<DirectoryTile[]> {
		const origin = pdsDestination(actor.pds);
		if (!origin) return [];
		const res = await rpcFor(origin).get('com.atproto.repo.listRecords', {
			params: { repo: actor.did as never, collection: NSID_TILE as never, limit: 100 },
			signal
		});
		if (!res.ok) return [];
		return (res.data as { records: { uri: string; value: unknown }[] }).records.flatMap((r) => {
			const tile = mapMaslRecord(r, actor);
			return tile ? [tile] : [];
		});
	}

	return {
		name: 'relay',
		async all(signal) {
			const relay = rpcFor(config.relayUrl);
			const dids: string[] = [];
			let cursor: string | undefined;
			do {
				const res = await relay.get('com.atproto.sync.listReposByCollection', {
					params: { collection: NSID_TILE as never, limit: 500, cursor },
					signal
				});
				if (!res.ok) throw new Error('relay listReposByCollection failed');
				const data = res.data as { repos: { did: string }[]; cursor?: string };
				for (const r of data.repos) if (isDid(r.did) && !dids.includes(r.did)) dids.push(r.did);
				cursor = data.repos.length > 0 ? data.cursor : undefined;
			} while (cursor && dids.length < MAX_REPOS);

			const perRepo = await pool(dids.slice(0, MAX_REPOS), CONCURRENCY, async (did) => {
				try {
					return await listTiles(await resolve(did), signal);
				} catch {
					return [];
				}
			});
			return perRepo.flat();
		},
		async get(actorId, rkey) {
			const actor = await resolve(actorId);
			const origin = pdsDestination(actor.pds);
			if (!origin) return null;
			const res = await rpcFor(origin).get('com.atproto.repo.getRecord', {
				params: { repo: actor.did as never, collection: NSID_TILE as never, rkey }
			});
			if (!res.ok) return null;
			return mapMaslRecord(res.data as { uri: string; value: unknown }, actor);
		}
	};
}
