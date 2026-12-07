/** Fitting a tile to its box (spec §6.3). */
import type { MaslSizing, SizeLimits } from '@dasl/tile-lexicon';
import type { CardWidth, TileView } from '../gallery/schema';
import { sanitiseAspect, type Size } from './geometry';

const FLOOR = 48;

const ratio = (w?: number, h?: number) =>
	typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : undefined;

/** The shape to offer a tile (§6.3), by preference: declared size, first sized screenshot, fallback. */
export function aspectOf(input: { sizing?: MaslSizing; screenshots?: { width?: number; height?: number }[] }, fallback: number): number {
	const { sizing, screenshots } = input;
	const candidates = [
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

/** A stage this tall shows tiles at the size their authors designed them for (§6.1). */
export const REFERENCE_HEIGHT = 800;
/**
 * Taller stages would zoom every tile up together, to at most this. Held at 1 for now: the tile loader
 * measures a frame as drawn (zoom included), so above 1 it takes every settle for a resize, guards the
 * tile against clicks and tells it its size on screen. Raise it (the design's 1.5) once the loader
 * measures the frame's own size.
 */
export const MAX_ZOOM = 1;
const MIN_SCALE = 0.05;

/** The one zoom every tile on this stage is drawn at: H ÷ 800, between 1 and 1.5. */
export function stageZoom(zone: Size): number {
	const z = zone.height / REFERENCE_HEIGHT;
	return Number.isFinite(z) ? Math.min(MAX_ZOOM, Math.max(1, z)) : 1;
}

/** What a tile that can resize is offered, in its own pixels: its box at the zoom, full height. */
export function roomFor(aspect: number, zone: Size, zoom: number): Size {
	return { width: Math.min(zone.height * aspect, zone.width) / zoom, height: zone.height / zoom };
}

/**
 * How a frame sits on the stage. `box` is its space on the stage (always the zone's full height);
 * `view` is that space in the tile's own pixels, the window the frame is centred in or scrolls in.
 */
export interface TileFit {
	box: Size;
	scale: number;
	view: Size;
	frame: Size;
	scrolls: boolean;
}

/**
 * Draws a frame at the zoom, or smaller only when it is wider than the zone (§6.1, §6.3). A frame that
 * scrolls has its window widened by `gutter`, the browser's scroll bar, so the bar sits beside the tile.
 */
export function fitTile(frame: Size, zone: Size, zoom: number, gutter = 0): TileFit {
	if (!(positive(frame.width) && positive(frame.height))) {
		return { box: { ...zone }, scale: 1, view: { ...zone }, frame: { ...zone }, scrolls: false };
	}
	const scaleFor = (width: number) => Math.max(MIN_SCALE, Math.min(zoom, zone.width / width));
	const scrollsAt = (scale: number) => frame.height > zone.height / scale + 0.5;
	let width = frame.width;
	let scale = scaleFor(width);
	let scrolls = scrollsAt(scale);
	if (scrolls && gutter > 0) {
		scale = scaleFor(frame.width + gutter);
		// Drawn that much smaller, it may fit after all: then it needs no bar.
		scrolls = scrollsAt(scale);
		if (scrolls) width = frame.width + gutter;
	}
	return {
		box: { width: width * scale, height: zone.height },
		scale,
		view: { width, height: zone.height / scale },
		frame: { width: frame.width, height: frame.height },
		scrolls
	};
}

/** True when a tile declares both a width and a height: it has an Actual size to show. */
export function hasDeclaredSize(sizing?: MaslSizing): boolean {
	return positive(sizing?.width) !== undefined && positive(sizing?.height) !== undefined;
}

/** A tile's look on its card, as its entry holds it (issue #7). */
export interface CardLook {
	view?: TileView;
	cardWidth?: CardWidth;
}

/** The widths a card can have: Full width or Snap for a tile that declares a size; else Full, Landscape, Portrait. */
export function widthChoices(sized: boolean): CardWidth[] {
	return sized ? ['full', 'snap'] : ['full', 'landscape', 'portrait'];
}

/** A tile with a declared size snaps to it; one without fills the stage's width. */
export function defaultWidth(sized: boolean): CardWidth {
	return sized ? 'snap' : 'full';
}

/** The width a card has: the one chosen if it suits the tile, else the tile's default. */
export function widthOf(chosen: CardWidth | undefined, sized: boolean): CardWidth {
	return chosen !== undefined && widthChoices(sized).includes(chosen) ? chosen : defaultWidth(sized);
}

/** No card is narrower than this, unless the stage is: room for the bar's icon, a few letters and ⋯. */
export const MIN_CARD = 160;
const SHAPES: Partial<Record<CardWidth, number>> = { landscape: 4 / 3, portrait: 3 / 4 };

/**
 * How a tile sits in its card (issues #5, #7). `width` is the card's; its height is always the stage's. `run` is
 * the size the tile is told it is, locked (`limits` min = max) so its own requests to resize are answered with
 * the same size. Nothing is scaled; an axis the tile overflows scrolls in the card.
 */
export interface TilePlacement {
	width: number;
	run: Size;
	limits: SizeLimits;
}

/**
 * `room` is the most a card can have: the stage's width less its gaps, by the card's height under its bar. Fill
 * (the default) offers the tile the card, kept within any declared range; Actual size runs its declared size. A
 * card shaped to its tile is widened by `gutter`, the browser's scroll bar, when the tile is taller than the card.
 */
export function placeTile(look: CardLook, sizing: MaslSizing | undefined, room: Size, gutter = 0): TilePlacement {
	const sized = hasDeclaredSize(sizing);
	const choice = widthOf(look.cardWidth, sized);
	const most = Math.max(1, positive(room.width) ?? 1);
	const tall = positive(room.height) ?? 0;
	const base = choice === 'snap' ? positive(sizing?.width)! : choice === 'full' ? most : tall * SHAPES[choice]!;
	let width = Math.min(Math.max(base, Math.min(MIN_CARD, most)), most);

	const actual = look.view === 'actual' && sized;
	const along = (dim: 'width' | 'height'): number => {
		if (actual) return Math.max(FLOOR, positive(sizing?.[dim])!);
		const Dim = dim === 'width' ? 'Width' : 'Height';
		const lo = Math.max(FLOOR, positive(sizing?.[`min${Dim}`]) ?? FLOOR);
		const hi = Math.max(lo, positive(sizing?.[`max${Dim}`]) ?? Infinity);
		return Math.min(Math.max(dim === 'width' ? width : tall, lo), hi);
	};
	const run = { width: along('width'), height: along('height') };
	if (choice !== 'full' && run.height > tall + 0.5) width = Math.min(most, width + Math.max(0, gutter));
	return {
		width,
		run,
		limits: { minWidth: run.width, maxWidth: run.width, minHeight: run.height, maxHeight: run.height }
	};
}
