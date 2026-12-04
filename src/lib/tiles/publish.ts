/**
 * Publishing a parsed `.tile` to the signed-in account (§5.5): each distinct resource is uploaded
 * as a blob and checked against what was sent, then one `ing.dasl.masl` record names them all.
 * Nothing is written until every upload has been checked.
 */
import { encode } from '@atcute/cbor';
import { CODEC_DCBOR, create, fromString as parseCid, toString as cidToString } from '@atcute/cid';
import {
	blobUploadType,
	uploadedBlobRef,
	verifyUploadedBlob,
	type BlobRef,
	type Masl,
	type StoredResourceEntry,
	type UploadedBlob
} from '@dasl/tile-lexicon';
import { NSID_TILE } from '#lib/at/ids.js';
import type { RepoReader, RepoWriter } from '#lib/at/repo.js';
import type { ParsedTile } from './tilefile.js';

export interface PublishProgress {
	done: number;
	total: number;
	/** The file being sent, or just sent. */
	path?: string;
}

export interface PublishOptions {
	rkey: string;
	/** When updating: the `cid` of the tile this replaces. */
	prev?: string;
	now: string;
	onProgress?: (p: PublishProgress) => void;
}

export async function publishTile(repo: RepoWriter, parsed: ParsedTile, opts: PublishOptions): Promise<{ uri: string; cid: string }> {
	// One upload per distinct file: two paths with the same bytes share a blob.
	const distinct = new Map<string, { path: string; bytes: Uint8Array }>();
	for (const [path, r] of parsed.resources) if (!distinct.has(r.cid)) distinct.set(r.cid, { path, bytes: r.bytes });

	const total = distinct.size;
	let done = 0;
	opts.onProgress?.({ done, total });
	const refs = new Map<string, BlobRef>();
	for (const [cid, { path, bytes }] of distinct) {
		opts.onProgress?.({ done, total, path });
		const answer = (await repo.uploadBlob(bytes)) as UploadedBlob;
		const ours: BlobRef = { $type: 'blob', ref: { $link: cid }, mimeType: blobUploadType, size: bytes.length };
		refs.set(cid, verifyUploadedBlob(path, ours, uploadedBlobRef(answer)));
		opts.onProgress?.({ done: ++done, total, path });
	}

	const resources: Record<string, StoredResourceEntry> = {};
	for (const [path, r] of parsed.resources) resources[path] = { ...r.headers, src: refs.get(r.cid)! };
	const tile: Masl = { ...parsed.manifest, resources };
	if (opts.prev) tile.prev = { $link: opts.prev };

	const cid = cidToString(await create(CODEC_DCBOR, encode(tile)));
	const written = await repo.putRecord(NSID_TILE, opts.rkey, { $type: NSID_TILE, cid, tile, createdAt: opts.now });
	return { uri: written.uri, cid };
}

/** Whether a record's `cid` is a CID: only then can a new version name it as `prev`. */
function isCid(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	try {
		parseCid(value);
		return true;
	} catch {
		return false;
	}
}

interface TileRecord {
	cid?: unknown;
	tile?: { name?: unknown };
}

/**
 * A tile of yours this file looks like a new version of: the one it names as `prev`, or else
 * one with the same name.
 */
export async function findExistingTile(repo: RepoReader, parsed: ParsedTile): Promise<{ rkey: string; cid: string; name: string } | null> {
	const records = (await repo.listAll<TileRecord>(NSID_TILE)).filter((r) => isCid(r.value?.cid));
	const prev = parsed.manifest.prev?.$link;
	const hit = (prev && records.find((r) => r.value.cid === prev)) || records.find((r) => r.value.tile?.name === parsed.manifest.name);
	if (!hit) return null;
	return {
		rkey: hit.uri.split('/').pop()!,
		cid: hit.value.cid as string,
		name: typeof hit.value.tile?.name === 'string' ? hit.value.tile.name : (parsed.manifest.name ?? '')
	};
}
