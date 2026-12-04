/**
 * The `[actor=actor]` route segment: `@handle` or `@did:…`. Kept as written, so it encodes back losslessly.
 * src/params.ts loads this in plain Node at build time, so it imports packages only.
 */
import { isDid, isHandle } from '@atcute/lexicons/syntax';

export function matchActorParam(segment: string): string | undefined {
	if (!segment.startsWith('@')) return undefined;
	const actor = segment.slice(1);
	return isDid(actor) || isHandle(actor) ? segment : undefined;
}

/** The actor a matched segment names: no `@`, handles lower-cased. */
export function actorFromParam(segment: string): string {
	const actor = segment.replace(/^@/, '');
	return isDid(actor) ? actor : actor.toLowerCase();
}
