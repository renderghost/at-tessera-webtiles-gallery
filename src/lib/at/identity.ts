/**
 * Identity resolution: handle or DID → { did, handle, pds }.
 * Handles resolve by DNS-over-HTTPS and the well-known file at once; the first answer wins.
 */
import {
	AmbiguousHandleError,
	AtprotoWebDidDocumentResolver,
	CompositeDidDocumentResolver,
	DidNotFoundError,
	DocumentNotFoundError,
	DohJsonHandleResolver,
	ImproperDidError,
	InvalidResolvedHandleError,
	LocalActorResolver,
	PlcDidDocumentResolver,
	UnsupportedDidMethodError,
	WellKnownHandleResolver,
	type HandleResolver,
	type ResolveHandleOptions
} from '@atcute/identity-resolver';
import type { ActorIdentifier, AtprotoDid, Handle } from '@atcute/lexicons/syntax';
import { config } from '../config';
import { isDid, isHandle } from './ids';

export type Actor = { did: string; handle?: string; pds: string };
export type IdentityErrorKind = 'not-found' | 'invalid' | 'network';

export class IdentityError extends Error {
	override name = 'IdentityError';
	constructor(
		readonly kind: IdentityErrorKind,
		message: string,
		options?: ErrorOptions
	) {
		super(message, options);
	}
}

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { actor: Actor; expires: number }>();

export function clearIdentityCache(): void {
	cache.clear();
}

/** DNS and HTTP in parallel; succeeds with the first answer, and reports "not found" over a network failure. */
class EitherHandleResolver implements HandleResolver {
	constructor(
		private dns: HandleResolver,
		private http: HandleResolver
	) {}

	async resolve(handle: Handle, options?: ResolveHandleOptions): Promise<AtprotoDid> {
		const controller = new AbortController();
		options?.signal?.addEventListener('abort', () => controller.abort(), { once: true });
		const opts = { ...options, signal: controller.signal };
		try {
			const did = await Promise.any([this.dns.resolve(handle, opts), this.http.resolve(handle, opts)]);
			controller.abort();
			return did;
		} catch (err) {
			const errors = err instanceof AggregateError ? err.errors : [err];
			throw (
				errors.find((e) => e instanceof AmbiguousHandleError || e instanceof InvalidResolvedHandleError) ??
				errors.find((e) => e instanceof DidNotFoundError) ??
				errors[0]
			);
		}
	}
}

/** The actor resolver Tessera uses everywhere, OAuth included (DoH, not a third-party AppView). */
export function actorResolver(fetchFn: typeof fetch = (...args) => fetch(...args)) {
	return new LocalActorResolver({
		handleResolver: new EitherHandleResolver(
			new DohJsonHandleResolver({ dohUrl: config.dohUrl, fetch: fetchFn }),
			new WellKnownHandleResolver({ fetch: fetchFn })
		),
		didDocumentResolver: new CompositeDidDocumentResolver({
			methods: {
				plc: new PlcDidDocumentResolver({ apiUrl: config.plcUrl, fetch: fetchFn }),
				web: new AtprotoWebDidDocumentResolver({ fetch: fetchFn })
			}
		})
	});
}

function classify(err: unknown): IdentityErrorKind {
	for (let e: unknown = err; e instanceof Error; e = e.cause) {
		if (e instanceof DidNotFoundError || e instanceof DocumentNotFoundError) return 'not-found';
		if (
			e instanceof InvalidResolvedHandleError ||
			e instanceof AmbiguousHandleError ||
			e instanceof ImproperDidError ||
			e instanceof UnsupportedDidMethodError
		)
			return 'invalid';
		if (e.message === 'missing pds endpoint') return 'invalid';
	}
	return 'network';
}

/** Normalises '@Alice.Test' to 'alice.test'; DIDs pass through untouched. */
export function normaliseActor(input: string): string {
	const trimmed = input.trim().replace(/^@/, '');
	return isDid(trimmed) ? trimmed : trimmed.toLowerCase();
}

export async function resolveActor(handleOrDid: string, fetchFn: typeof fetch = fetch): Promise<Actor> {
	const id = normaliseActor(handleOrDid);
	const byHandle = !isDid(id);
	if (!isDid(id) && !isHandle(id)) {
		throw new IdentityError('invalid', `“${handleOrDid}” is not a handle or DID`);
	}

	const hit = cache.get(id);
	if (hit && hit.expires > Date.now()) return hit.actor;

	let resolved;
	try {
		resolved = await actorResolver((...args) => fetchFn(...args)).resolve(id as ActorIdentifier);
	} catch (err) {
		const kind = classify(err);
		throw new IdentityError(kind, `Could not resolve ${id} (${kind})`, { cause: err });
	}

	const verified = resolved.handle !== 'handle.invalid';
	if (byHandle && !verified) {
		throw new IdentityError('invalid', `${id} does not point back to its DID`);
	}
	const actor: Actor = {
		did: resolved.did,
		handle: verified ? resolved.handle : undefined,
		pds: resolved.pds.replace(/\/+$/, '')
	};
	const entry = { actor, expires: Date.now() + TTL_MS };
	cache.set(id, entry);
	cache.set(actor.did, entry);
	if (actor.handle) cache.set(actor.handle, entry);
	return actor;
}
