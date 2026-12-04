/** AT Protocol identifiers used by Tessera. */
import { now as tidNow } from '@atcute/tid';
import { isDid as isDidSyntax, isHandle as isHandleSyntax, isNsid, isRecordKey } from '@atcute/lexicons/syntax';

export const NSID_GALLERY = 'host.renderg.tessera.gallery';
export const NSID_PAGE = 'host.renderg.tessera.page';
export const NSID_TILE = 'ing.dasl.masl';

/** Parts of an at:// record URI. `did` holds the authority as written: a DID or a handle. */
export type AtUri = { did: string; collection: string; rkey: string };

export const isDid = (s: string): boolean => isDidSyntax(s);
export const isHandle = (s: string): boolean => isHandleSyntax(s);
export const isRkey = (s: string): boolean => isRecordKey(s);

export function parseAtUri(s: string): AtUri | null {
	if (typeof s !== 'string' || !s.startsWith('at://')) return null;
	const parts = s.slice(5).split('/');
	if (parts.length !== 3) return null;
	const [authority, collection, rkey] = parts.map((p) => {
		try {
			return decodeURIComponent(p);
		} catch {
			return '';
		}
	});
	if (!(isDid(authority) || isHandle(authority))) return null;
	if (!isNsid(collection) || !isRkey(rkey)) return null;
	return { did: authority, collection, rkey };
}

export function formatAtUri(u: AtUri): string {
	return `at://${u.did}/${u.collection}/${u.rkey}`;
}

export function newTid(): string {
	return tidNow();
}
