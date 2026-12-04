/**
 * Typed access to a repository: public reads from any PDS, authenticated writes
 * through the OAuth session's fetch handler.
 */
import { Client, simpleFetchHandler, type FetchHandler, type FetchHandlerObject } from '@atcute/client';
import type {} from '@atcute/atproto';
import type { Actor } from './identity';

export type RepoErrorKind = 'not-found' | 'conflict' | 'auth' | 'network' | 'invalid' | 'rate-limited' | 'unknown';

export class RepoError extends Error {
	override name = 'RepoError';
	constructor(
		readonly kind: RepoErrorKind,
		message: string,
		readonly status?: number,
		options?: ErrorOptions
	) {
		super(message, options);
	}
}

/** The most listRecords pages listAll reads (100 records each). */
export const MAX_LIST_PAGES = 20;

export interface RecordOf<T> {
	uri: string;
	cid: string;
	value: T;
}

export interface RepoReader {
	did: string;
	getRecord<T>(collection: string, rkey: string): Promise<RecordOf<T> | null>;
	listAll<T>(collection: string): Promise<RecordOf<T>[]>;
}

export type RepoWrite =
	| { action: 'create' | 'update'; collection: string; rkey: string; value: unknown }
	| { action: 'delete'; collection: string; rkey: string };

export interface RepoWriter extends RepoReader {
	putRecord(
		collection: string,
		rkey: string,
		value: unknown,
		swapRecord?: string | null
	): Promise<{ uri: string; cid: string }>;
	applyWrites(writes: RepoWrite[]): Promise<void>;
	uploadBlob(bytes: Uint8Array): Promise<unknown>;
}

type Failed = { ok: false; status: number; data: { error?: string; message?: string } };

const AUTH_ERRORS = new Set(['ExpiredToken', 'InvalidToken', 'AuthRequired', 'AuthMissing', 'InvalidDPoPProof']);

function fromResponse(res: Failed, what: string): RepoError {
	const code = res.data?.error ?? 'Unknown';
	const message = `${what}: ${code}${res.data?.message ? ` — ${res.data.message}` : ''}`;
	let kind: RepoErrorKind;
	if (code === 'InvalidSwap') kind = 'conflict';
	else if (res.status === 401 || res.status === 403 || AUTH_ERRORS.has(code)) kind = 'auth';
	else if (res.status === 429 || code === 'RateLimitExceeded') kind = 'rate-limited';
	else if (code === 'RecordNotFound' || res.status === 404) kind = 'not-found';
	else if (res.status >= 400 && res.status < 500) kind = 'invalid';
	else kind = 'unknown';
	return new RepoError(kind, message, res.status);
}

function fromThrown(err: unknown, what: string): RepoError {
	if (err instanceof RepoError) return err;
	const name = err instanceof Error ? err.name : '';
	if (/TokenRefresh|OAuth|Session/i.test(name)) {
		return new RepoError('auth', `${what}: session expired`, undefined, { cause: err });
	}
	if (err instanceof TypeError || name === 'AbortError' || name === 'TimeoutError') {
		return new RepoError('network', `${what}: network unavailable`, undefined, { cause: err });
	}
	return new RepoError('unknown', `${what}: ${err instanceof Error ? err.message : String(err)}`, undefined, {
		cause: err
	});
}

/** Runs a request, turning thrown failures into RepoError. */
async function attempt<R>(what: string, fn: () => Promise<R>): Promise<R> {
	try {
		return await fn();
	} catch (err) {
		throw fromThrown(err, what);
	}
}

function reader(did: string, rpc: Client): RepoReader {
	return {
		did,
		async getRecord<T>(collection: string, rkey: string) {
			const res = await attempt('getRecord', () =>
				rpc.get('com.atproto.repo.getRecord', {
					params: { repo: did as never, collection: collection as never, rkey }
				})
			);
			if (!res.ok) {
				if (res.data?.error === 'RecordNotFound') return null;
				throw fromResponse(res as Failed, 'getRecord');
			}
			const data = res.data as { uri: string; cid?: string; value: unknown };
			return { uri: data.uri, cid: data.cid ?? '', value: data.value as T };
		},
		async listAll<T>(collection: string) {
			const out: RecordOf<T>[] = [];
			let cursor: string | undefined;
			const seen = new Set<string>();
			let pages = 0;
			do {
				const res = await attempt('listRecords', () =>
					rpc.get('com.atproto.repo.listRecords', {
						params: { repo: did as never, collection: collection as never, limit: 100, cursor }
					})
				);
				if (!res.ok) throw fromResponse(res as Failed, 'listRecords');
				const data = res.data as { cursor?: string; records: { uri: string; cid: string; value: unknown }[] };
				for (const r of data.records) out.push({ uri: r.uri, cid: r.cid, value: r.value as T });
				cursor = data.records.length > 0 ? data.cursor : undefined;
				// A PDS that repeats a cursor would otherwise loop forever.
				if (cursor && seen.has(cursor)) cursor = undefined;
				if (cursor) seen.add(cursor);
				// Tessera's collections hold a few hundred records at most: a PDS that never stops is not followed.
			} while (cursor && ++pages < MAX_LIST_PAGES);
			return out;
		}
	};
}

export function publicRepo(actor: Pick<Actor, 'did' | 'pds'>, fetchFn: typeof fetch = fetch): RepoReader {
	const rpc = new Client({
		handler: simpleFetchHandler({ service: actor.pds, fetch: (...args) => fetchFn(...args) })
	});
	return reader(actor.did, rpc);
}

export function authedRepo(did: string, handler: FetchHandler | FetchHandlerObject): RepoWriter {
	const rpc = new Client({ handler });
	return {
		...reader(did, rpc),
		async putRecord(collection, rkey, value, swapRecord) {
			const input: Record<string, unknown> = { repo: did, collection, rkey, record: value };
			if (swapRecord !== undefined) input.swapRecord = swapRecord;
			const res = await attempt('putRecord', () =>
				rpc.post('com.atproto.repo.putRecord', { input: input as never })
			);
			if (!res.ok) throw fromResponse(res as Failed, 'putRecord');
			const data = res.data as { uri: string; cid: string };
			return { uri: data.uri, cid: data.cid };
		},
		async applyWrites(writes) {
			const input = {
				repo: did,
				writes: writes.map((w) =>
					w.action === 'delete'
						? { $type: 'com.atproto.repo.applyWrites#delete', collection: w.collection, rkey: w.rkey }
						: {
								$type: `com.atproto.repo.applyWrites#${w.action}`,
								collection: w.collection,
								rkey: w.rkey,
								value: w.value
							}
				)
			};
			const res = await attempt('applyWrites', () =>
				rpc.post('com.atproto.repo.applyWrites', { input: input as never })
			);
			if (!res.ok) throw fromResponse(res as Failed, 'applyWrites');
		},
		async uploadBlob(bytes) {
			const res = await attempt('uploadBlob', () =>
				rpc.post('com.atproto.repo.uploadBlob', {
					input: bytes,
					headers: { 'content-type': 'application/octet-stream' }
				})
			);
			if (!res.ok) throw fromResponse(res as Failed, 'uploadBlob');
			return (res.data as { blob: unknown }).blob;
		}
	};
}
