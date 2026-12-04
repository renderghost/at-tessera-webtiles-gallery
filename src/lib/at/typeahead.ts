/**
 * Account suggestions as a handle is typed on sign-in, from the public Bluesky AppView
 * (`app.bsky.actor.searchActorsTypeahead`, no session needed). Only a help: any failure is simply no
 * suggestions, and a handle typed in full signs in whether or not it was suggested.
 */
import { isDid, isHandle } from '@atcute/lexicons/syntax';
import { config } from '../config';

export interface AccountSuggestion {
	did: string;
	handle: string;
	displayName?: string;
	/** An https URL. */
	avatar?: string;
}

export const SUGGESTION_LIMIT = 6;
const MIN_CHARS = 2;
const NAME_MAX = 64;

/** What to search for, or null when what was typed isn't worth asking about. */
export function typeaheadQuery(typed: string): string | null {
	const q = typed.trim().replace(/^@/, '').toLowerCase();
	if (q.length < MIN_CHARS) return null;
	// A DID or an address is already exact: nothing to suggest.
	if (q.startsWith('did:') || q.includes('/') || q.includes(':')) return null;
	return q;
}

function suggestion(actor: unknown): AccountSuggestion | null {
	if (!actor || typeof actor !== 'object') return null;
	const a = actor as Record<string, unknown>;
	if (typeof a.did !== 'string' || !isDid(a.did)) return null;
	if (typeof a.handle !== 'string') return null;
	const handle = a.handle.toLowerCase();
	if (handle === 'handle.invalid' || !isHandle(handle)) return null;
	const name = typeof a.displayName === 'string' ? [...a.displayName.trim()].slice(0, NAME_MAX).join('') : '';
	const avatar = typeof a.avatar === 'string' && a.avatar.startsWith('https://') ? a.avatar : undefined;
	return { did: a.did, handle, displayName: name || undefined, avatar };
}

export async function suggestAccounts(
	typed: string,
	opts: { fetch?: typeof fetch; signal?: AbortSignal } = {}
): Promise<AccountSuggestion[]> {
	const q = typeaheadQuery(typed);
	if (!q) return [];
	const url = new URL(`${config.typeaheadUrl}/xrpc/app.bsky.actor.searchActorsTypeahead`);
	url.searchParams.set('q', q);
	url.searchParams.set('limit', String(SUGGESTION_LIMIT));
	try {
		const res = await (opts.fetch ?? fetch)(url, { signal: opts.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
		if (!res.ok) return [];
		const body = (await res.json()) as { actors?: unknown };
		if (!Array.isArray(body?.actors)) return [];
		const seen = new Set<string>();
		const found: AccountSuggestion[] = [];
		for (const actor of body.actors) {
			const s = suggestion(actor);
			if (!s || seen.has(s.did)) continue;
			seen.add(s.did);
			found.push(s);
		}
		return found.slice(0, SUGGESTION_LIMIT);
	} catch {
		return [];
	}
}
