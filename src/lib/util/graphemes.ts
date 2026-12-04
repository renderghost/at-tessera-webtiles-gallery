/** Grapheme-aware helpers for names and emoji (user-perceived characters, not code units). */
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function graphemes(s: string): string[] {
	return Array.from(segmenter.segment(s), (part) => part.segment);
}

export function graphemeCount(s: string): number {
	let n = 0;
	for (const _ of segmenter.segment(s)) n++;
	return n;
}

const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]️?⃣)/u;

/** True when `s` is exactly one emoji (including ZWJ sequences, flags and keycaps). */
export function isSingleEmoji(s: string): boolean {
	return graphemeCount(s) === 1 && EMOJI.test(s);
}

export function truncateGraphemes(s: string, n: number): string {
	const parts = graphemes(s);
	return parts.length <= n ? s : parts.slice(0, n).join('');
}
