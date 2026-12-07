/**
 * Stage geometry (spec §6.1): the safe zone, each tile's box, and where every
 * slot sits for a (possibly fractional) position along the strip.
 */
export interface Size {
	width: number;
	height: number;
}

export interface Zone {
	width: number;
	height: number;
	centreX: number;
	centreY: number;
	compact: boolean;
}

export interface StageInsets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

/** x, y: the box centre in stage pixels; width, height: the unscaled box. */
export interface SlotLayout {
	index: number;
	x: number;
	y: number;
	width: number;
	height: number;
	scale: number;
	distance: number;
}

/**
 * Neighbours are drawn at full size, only dimmed: a live tile drawn at any other scale is measured wrongly by
 * the tile loader, which then guards it against clicks and tells it a size it isn't (issue #5).
 */
export const NEIGHBOUR_SCALE = 1;
export const COMPACT_MAX_WIDTH = 640;
const MIN_ASPECT = 1 / 20;
const MAX_ASPECT = 20;

const finite = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function safeZone(stage: Size, insets: StageInsets): Zone {
	const compact = stage.width <= COMPACT_MAX_WIDTH;
	const availW = Math.max(0, finite(stage.width) - insets.left - insets.right);
	const availH = Math.max(0, finite(stage.height) - insets.top - insets.bottom);
	const gutter = compact ? 20 : Math.max(48, Math.round(0.06 * availW));
	const pad = compact ? 12 : 24;
	return {
		width: Math.max(1, availW - 2 * gutter),
		height: Math.max(1, availH - 2 * pad),
		centreX: insets.left + availW / 2,
		centreY: insets.top + availH / 2,
		compact
	};
}

export function gapFor(zone: Zone): number {
	return zone.compact ? 12 : 24;
}

/** The bar along the top of every card: the tile's icon and name, and the owner's switches (issue #7). */
export const CARD_BAR = 44;

/**
 * The most room a card has (issues #5, #7): the safe zone less a gap each side, so a full-width card's
 * neighbours show their full gutter (6% of the width, at least 48 px; 20 px compact) beyond the gap. Every card
 * is this tall; its width follows its tile.
 */
export function cardFor(zone: Zone): Size {
	return { width: Math.max(1, zone.width - 2 * gapFor(zone)), height: Math.max(1, zone.height) };
}

/** A usable aspect ratio: non-finite or non-positive → fallback (itself sanitised, else 1); clamped to [1/20, 20]. */
export function sanitiseAspect(a: number, fallback: number): number {
	const value = Number.isFinite(a) && a > 0 ? a : Number.isFinite(fallback) && fallback > 0 ? fallback : 1;
	return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, value));
}

/** §6.1: full height H at aspect a, unless that is wider than W, then width-capped. */
export function boxFor(aspect: number, zone: Zone): Size {
	const a = sanitiseAspect(aspect, zone.width / zone.height);
	const width = zone.height * a;
	return width > zone.width ? { width: zone.width, height: zone.width / a } : { width, height: zone.height };
}

/** Centres for the layout with slot `c` current, built outwards from the zone centre. */
function layoutAround(boxes: Size[], c: number, zone: Zone): { xs: number[]; scales: number[] } {
	const n = boxes.length;
	const gap = gapFor(zone);
	const scales = boxes.map((_, i) => (i === c ? 1 : NEIGHBOUR_SCALE));
	const half = (i: number) => (finite(boxes[i].width) * scales[i]) / 2;
	const xs = new Array<number>(n);
	xs[c] = zone.centreX;
	for (let i = c + 1; i < n; i++) xs[i] = xs[i - 1] + half(i - 1) + gap + half(i);
	for (let i = c - 1; i >= 0; i--) xs[i] = xs[i + 1] - half(i + 1) - gap - half(i);
	return { xs, scales };
}

export function layoutStrip(boxes: Size[], position: number, zone: Zone): SlotLayout[] {
	const n = boxes.length;
	if (n === 0) return [];
	const pos = finite(position);
	const k = Math.min(Math.max(Math.floor(pos), 0), n - 1);
	const t = Math.min(Math.max(pos - k, 0), 1);
	const from = layoutAround(boxes, k, zone);
	const to = layoutAround(boxes, Math.min(k + 1, n - 1), zone);

	let xs = from.xs.map((x, i) => lerp(x, to.xs[i], t));
	let scales = from.scales.map((s, i) => lerp(s, to.scales[i], t));

	// Rubber-banding beyond either end: the end layout, translated.
	const pitch = n > 1 ? from.xs[1] - from.xs[0] : finite(boxes[0].width) + gapFor(zone);
	if (pos < 0 || pos > n - 1) {
		const end = pos < 0 ? 0 : n - 1;
		const base = layoutAround(boxes, end, zone);
		// The step at that end: cards of different widths are different distances apart.
		const endPitch = n < 2 ? pitch : pos < 0 ? base.xs[1] - base.xs[0] : base.xs[n - 1] - base.xs[n - 2];
		const over = pos - end;
		xs = base.xs.map((x) => x - over * endPitch);
		scales = base.scales;
	}

	return boxes.map((box, i) => ({
		index: i,
		x: finite(xs[i], zone.centreX),
		y: zone.centreY,
		width: finite(box.width),
		height: finite(box.height),
		scale: finite(scales[i], NEIGHBOUR_SCALE),
		distance: Math.abs(i - pos)
	}));
}

/** True when any part of a slot is on a stage this wide, or within `margin` of it. */
export function onStage(slot: SlotLayout, stageWidth: number, margin = 0): boolean {
	return slot.x + slot.width / 2 > -margin && slot.x - slot.width / 2 < stageWidth + margin;
}
