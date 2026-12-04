/** Fitting a tile to its box (spec §6.3). */
import type { MaslSizing, SizeLimits } from '@dasl/tile-lexicon';
import { sanitiseAspect, type Size } from './geometry';

const FLOOR = 48;

const ratio = (w?: number, h?: number) =>
	typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : undefined;

/** Aspect ratio, by preference: settled size (unless content-height), declared size, first sized screenshot, fallback. */
export function aspectOf(
	input: { sizing?: MaslSizing; screenshots?: { width?: number; height?: number }[]; settled?: Size },
	fallback: number
): number {
	const { sizing, screenshots, settled } = input;
	const contentHeight = sizing?.fit === 'height';
	const candidates = [
		contentHeight ? undefined : ratio(settled?.width, settled?.height),
		ratio(sizing?.width, sizing?.height),
		...(screenshots ?? []).map((s) => ratio(s.width, s.height))
	];
	return sanitiseAspect(candidates.find((a) => a !== undefined) ?? NaN, fallback);
}

const positive = (n: unknown): number | undefined => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined);

/** What to ask of a tile's frame for a box: fixed dimensions stay fixed; ranged ones are offered the box, clamped. */
export function frameRequest(box: Size, sizing?: MaslSizing): { limits: SizeLimits; want: Size } {
	const limits: SizeLimits = {};
	const want: Size = { width: box.width, height: box.height };
	const fit = sizing?.fit;

	for (const dim of ['width', 'height'] as const) {
		const Dim = dim === 'width' ? 'Width' : 'Height';
		const declared = positive(sizing?.[dim]);
		const min = positive(sizing?.[`min${Dim}`]);
		const max = positive(sizing?.[`max${Dim}`]);
		const fits = fit === dim || fit === 'both';
		if (declared !== undefined && min === undefined && max === undefined && !fits) {
			limits[`min${Dim}`] = declared;
			limits[`max${Dim}`] = declared;
			want[dim] = declared;
			continue;
		}
		let lo = min ?? FLOOR;
		let hi = max === undefined ? Infinity : Math.max(max, lo);
		if (dim === 'height' && fit === 'height') {
			// Content-height tiles are capped at the box; their content scrolls inside.
			hi = Math.min(hi, Math.max(box.height, FLOOR));
			lo = Math.min(lo, hi);
		}
		limits[`min${Dim}`] = lo;
		if (hi !== Infinity) limits[`max${Dim}`] = hi;
		want[dim] = Math.min(Math.max(box[dim], lo), hi);
	}
	return { limits, want };
}

/** Uniform scale that fits a frame of `frame` size into `box`: min of the two ratios, at least 0.05. */
export function frameScale(box: Size, frame: Size): number {
	const s = Math.min(box.width / frame.width, box.height / frame.height);
	if (!Number.isFinite(s) || s <= 0) return 1;
	return Math.max(0.05, s);
}
