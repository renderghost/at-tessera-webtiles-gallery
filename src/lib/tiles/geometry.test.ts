import { describe, expect, it } from 'vitest';
import { boxFor, cardFor, gapFor, layoutStrip, onStage, safeZone, sanitiseAspect, type Size } from './geometry';

const desktop = safeZone({ width: 1440, height: 900 }, { top: 56, right: 0, bottom: 0, left: 72 });
const phone = safeZone({ width: 390, height: 844 }, { top: 0, right: 0, bottom: 0, left: 0 });

describe('safeZone', () => {
	it('desktop: 6% gutter (at least 48), 24 px vertical padding, centred in the stage area', () => {
		// available width 1368 → gutter max(48, round(82.08)) = 82
		expect(desktop).toEqual({ width: 1368 - 2 * 82, height: 900 - 56 - 48, centreX: 72 + 684, centreY: 56 + 422, compact: false });
		expect(gapFor(desktop)).toBe(24);
	});

	it('compact: 20 px gutter, 12 px gap and padding', () => {
		expect(phone).toEqual({ width: 350, height: 820, centreX: 195, centreY: 422, compact: true });
		expect(gapFor(phone)).toBe(12);
	});

	it('never goes negative on a tiny stage', () => {
		const z = safeZone({ width: 30, height: 10 }, { top: 20, right: 0, bottom: 0, left: 0 });
		expect(z.width).toBeGreaterThan(0);
		expect(z.height).toBeGreaterThan(0);
	});

	it('uses the 48 px minimum gutter on a narrow desktop', () => {
		expect(safeZone({ width: 700, height: 600 }, { top: 0, right: 0, bottom: 0, left: 0 }).width).toBe(700 - 96);
	});
});

describe('sanitiseAspect', () => {
	it('falls back for non-finite or non-positive values and clamps to [1/20, 20]', () => {
		expect(sanitiseAspect(NaN, 1.5)).toBe(1.5);
		expect(sanitiseAspect(Infinity, 1.5)).toBe(1.5);
		expect(sanitiseAspect(0, 1.5)).toBe(1.5);
		expect(sanitiseAspect(-2, 1.5)).toBe(1.5);
		expect(sanitiseAspect(30, 1)).toBe(20);
		expect(sanitiseAspect(1 / 30, 1)).toBe(1 / 20);
		expect(sanitiseAspect(0.75, 1)).toBe(0.75);
		expect(sanitiseAspect(NaN, NaN)).toBe(1);
	});
});

describe('boxFor', () => {
	const { width: W, height: H } = desktop;
	it('fits 16:9 by width when H·a exceeds W', () => {
		expect(boxFor(16 / 9, desktop)).toEqual({ width: W, height: W / (16 / 9) });
	});
	it('makes portrait 3:4 full height', () => {
		expect(boxFor(3 / 4, desktop)).toEqual({ width: H * 0.75, height: H });
	});
	it('clamps 30:1 to 20:1 and caps by width', () => {
		expect(boxFor(30, desktop)).toEqual({ width: W, height: W / 20 });
	});
	it('falls back to the zone aspect for NaN', () => {
		const box = boxFor(NaN, desktop);
		expect(box.width).toBeCloseTo(W);
		expect(box.height).toBeCloseTo(H);
	});
	it('keeps an ultra-tall tile full height and narrow', () => {
		const box = boxFor(1 / 30, desktop);
		expect(box.width).toBeCloseTo(H / 20);
		expect(box.height).toBe(H);
	});
});

describe('cardFor', () => {
	it('is the safe zone less a gap each side: the same card for every tile', () => {
		expect(cardFor(desktop)).toEqual({ width: desktop.width - 48, height: desktop.height });
		expect(cardFor(phone)).toEqual({ width: 326, height: 820 });
	});

	it('leaves today\'s gutter of each neighbour showing: 82 px on this desktop, 20 px on a phone', () => {
		const card = cardFor(desktop);
		const slots = layoutStrip([card, card, card], 1, desktop);
		expect(1440 - (slots[2].x - card.width / 2)).toBeCloseTo(82);
		expect(slots[0].x + card.width / 2 - 72).toBeCloseTo(82);
		const pc = cardFor(phone);
		const ps = layoutStrip([pc, pc, pc], 1, phone);
		expect(390 - (ps[2].x - pc.width / 2)).toBeCloseTo(20);
	});

	it('never goes below 1 px', () => {
		const tiny = safeZone({ width: 30, height: 10 }, { top: 0, right: 0, bottom: 0, left: 0 });
		expect(cardFor(tiny).width).toBeGreaterThanOrEqual(1);
		expect(cardFor(tiny).height).toBeGreaterThanOrEqual(1);
	});
});

describe('layoutStrip', () => {
	const boxes: Size[] = [boxFor(1, desktop), boxFor(16 / 9, desktop), boxFor(3 / 4, desktop), boxFor(3 / 4, desktop)];
	const gap = gapFor(desktop);

	it('draws every slot at scale 1, neighbours included, with constant gaps', () => {
		for (let pos = 0; pos < boxes.length; pos++) {
			const slots = layoutStrip(boxes, pos, desktop);
			expect(slots[pos].x).toBeCloseTo(desktop.centreX);
			slots.forEach((s, i) => {
				expect(s.scale).toBe(1);
				expect(s.y).toBe(desktop.centreY);
				expect(s.distance).toBe(Math.abs(i - pos));
			});
			for (let i = 0; i + 1 < slots.length; i++) {
				const right = slots[i].x + slots[i].width / 2;
				const left = slots[i + 1].x - slots[i + 1].width / 2;
				expect(Math.abs(left - right - gap)).toBeLessThan(0.01);
			}
		}
	});

	it('keeps every slot at scale 1 mid-move', () => {
		for (const s of layoutStrip(boxes, 1.5, desktop)) expect(s.scale).toBe(1);
		expect(layoutStrip(boxes, 1.5, desktop)[1].distance).toBeCloseTo(0.5);
	});

	it('rubber-bands past the start by shifting everything right', () => {
		const rest = layoutStrip(boxes, 0, desktop);
		const pitch = rest[1].x - rest[0].x;
		const pulled = layoutStrip(boxes, -0.3, desktop);
		pulled.forEach((s, i) => expect(s.x).toBeCloseTo(rest[i].x + 0.3 * pitch));
		expect(pulled[0].scale).toBe(1);
	});

	it('rubber-bands past the end by shifting everything left', () => {
		const last = boxes.length - 1;
		const rest = layoutStrip(boxes, last, desktop);
		const pitch = rest[last].x - rest[last - 1].x;
		const pulled = layoutStrip(boxes, last + 0.5, desktop);
		pulled.forEach((s, i) => expect(s.x).toBeCloseTo(rest[i].x - 0.5 * pitch));
	});

	it('rubber-bands past the end by the last step, cards of different widths', () => {
		const mixed = [{ width: 400, height: 600 }, { width: 400, height: 600 }, { width: 1156, height: 600 }];
		const rest = layoutStrip(mixed, 2, desktop);
		const last = rest[2].x - rest[1].x;
		const pulled = layoutStrip(mixed, 2.5, desktop);
		pulled.forEach((s, i) => expect(s.x).toBeCloseTo(rest[i].x - 0.5 * last));
	});

	it('handles one slot and no slots, with no NaN anywhere', () => {
		expect(layoutStrip([], 0, desktop)).toEqual([]);
		const one = layoutStrip([boxes[0]], -0.5, desktop);
		expect(one[0].x).toBeCloseTo(desktop.centreX + 0.5 * (boxes[0].width + gap));
		const weird = layoutStrip([boxFor(NaN, desktop), boxFor(-1, desktop), boxFor(1e9, desktop)], NaN, desktop);
		for (const s of weird) for (const v of Object.values(s)) expect(Number.isFinite(v)).toBe(true);
	});
});

describe('onStage', () => {
	const at = (x: number, width: number) => ({ index: 0, x, y: 0, width, height: 100, scale: 1, distance: 3 });

	it('is true for a slot any part of which is on the stage', () => {
		expect(onStage(at(500, 200), 1000)).toBe(true);
		expect(onStage(at(-90, 200), 1000)).toBe(true);
		expect(onStage(at(-110, 200), 1000)).toBe(false);
		expect(onStage(at(1090, 200), 1000)).toBe(true);
		expect(onStage(at(1110, 200), 1000)).toBe(false);
	});

	it('counts a margin either side', () => {
		expect(onStage(at(-110, 200), 1000, 20)).toBe(true);
		expect(onStage(at(1110, 200), 1000, 20)).toBe(true);
		expect(onStage(at(-130, 200), 1000, 20)).toBe(false);
	});
});
