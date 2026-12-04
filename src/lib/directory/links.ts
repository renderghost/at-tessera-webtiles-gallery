/** Parses the three accepted ways to name a tile (spec §5.5). */
import { NSID_TILE, isDid, isHandle, isRkey } from '../at/ids';

export type TileLink = { actor: string; rkey: string };
export type TileLinkError = { error: 'empty' | 'unrecognised' | 'wrong-collection' | 'bad-rkey' };

function check(actor: string, rkey: string): TileLink | TileLinkError {
	if (!(isDid(actor) || isHandle(actor))) return { error: 'unrecognised' };
	if (!isRkey(rkey)) return { error: 'bad-rkey' };
	return { actor: isDid(actor) ? actor : actor.toLowerCase(), rkey };
}

export function parseTileLink(input: string): TileLink | TileLinkError {
	const s = input.trim();
	if (!s) return { error: 'empty' };

	if (s.startsWith('at://')) {
		const parts = s.slice(5).split('/');
		if (parts.length !== 3 || parts.some((p) => !p)) return { error: 'unrecognised' };
		const [actor, collection, rkey] = parts;
		if (collection !== NSID_TILE) return { error: 'wrong-collection' };
		return check(actor, rkey);
	}

	if (/^https?:\/\//i.test(s)) {
		let url: URL;
		try {
			url = new URL(s);
		} catch {
			return { error: 'unrecognised' };
		}
		if (url.hostname !== 'appmosphe.re' && url.hostname !== 'www.appmosphe.re') return { error: 'unrecognised' };
		const m = /^\/@([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
		if (!m) return { error: 'unrecognised' };
		return check(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
	}

	const m = /^@([^/\s]+)\/([^/]+)$/.exec(s);
	if (m) return check(m[1], m[2]);
	return { error: 'unrecognised' };
}

export function isTileLinkError(v: TileLink | TileLinkError): v is TileLinkError {
	return 'error' in v;
}
