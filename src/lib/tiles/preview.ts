/** Which static image stands in for a tile that is not running. */
export type Preview = { kind: 'screenshot'; url: string } | { kind: 'icon'; url: string } | { kind: 'glyph' };

export function pickPreview(
	tile: { screenshots: { url: string; width?: number; height?: number }[]; iconUrl?: string },
	aspect: number
): Preview {
	const target = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
	let best: { url: string; d: number } | undefined;
	for (const s of tile.screenshots ?? []) {
		if (!s?.url) continue;
		const known = s.width && s.height && s.width > 0 && s.height > 0;
		const d = known ? Math.abs(Math.log(s.width! / s.height! / target)) : 1;
		if (!best || d < best.d) best = { url: s.url, d };
	}
	if (best) return { kind: 'screenshot', url: best.url };
	if (tile.iconUrl) return { kind: 'icon', url: tile.iconUrl };
	return { kind: 'glyph' };
}

/** A tile's declared colour, if it is a plain hex or named colour; anything else could escape a style value. */
export function safeColour(v: unknown): string | undefined {
	if (typeof v !== 'string') return undefined;
	return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) || /^[a-z]{3,20}$/i.test(v) ? v : undefined;
}
