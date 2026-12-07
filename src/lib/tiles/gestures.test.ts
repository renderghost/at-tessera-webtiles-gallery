import { describe, expect, it } from 'vitest';
import { DragTracker, pickTarget, rubberBand, StripTrack, WheelStepper } from './gestures';

const PITCH = 600;

/** Simulates a drag: finger moves `dx` over `ms`, then returns pickTarget's answer. */
function drag(start: number, dx: number, ms: number, n = 10) {
	const tracker = new DragTracker();
	tracker.start(500, 300, 0);
	const steps = 10;
	for (let i = 1; i <= steps; i++) tracker.move(500 + (dx * i) / steps, 300, (ms * i) / steps);
	const position = start - tracker.dx / PITCH;
	return pickTarget({ start, position, velocityX: tracker.velocityX(), pitch: PITCH, n });
}

describe('pickTarget', () => {
	it('a slow small drag returns to start', () => {
		expect(drag(3, -80, 800)).toBe(3);
		expect(drag(3, 80, 800)).toBe(3);
	});

	it('a half-pitch drag advances', () => {
		expect(drag(3, -0.55 * PITCH, 1200)).toBe(4);
		expect(drag(3, 0.55 * PITCH, 1200)).toBe(2);
	});

	it('a flick advances at least one', () => {
		expect(drag(3, -60, 80)).toBe(4);
		expect(drag(3, 60, 80)).toBe(2);
	});

	it('a big flick across many slots lands within range and clamps at the ends', () => {
		const far = drag(2, -5 * PITCH, 250, 6);
		expect(far).toBe(5);
		expect(drag(1, 5 * PITCH, 250, 6)).toBe(0);
		for (const v of [-50, -5, 5, 50, NaN]) {
			const t = pickTarget({ start: 2, position: 2, velocityX: v, pitch: PITCH, n: 6 });
			expect(t).toBeGreaterThanOrEqual(0);
			expect(t).toBeLessThanOrEqual(5);
			expect(Number.isInteger(t)).toBe(true);
		}
		expect(pickTarget({ start: 0, position: 0, velocityX: 3, pitch: PITCH, n: 0 })).toBe(0);
	});
});

describe('rubberBand', () => {
	it('damps overshoot beyond both ends by 0.35', () => {
		expect(rubberBand(-1, 5)).toBeCloseTo(-0.35);
		expect(rubberBand(6, 5)).toBeCloseTo(4.7);
		expect(rubberBand(2.5, 5)).toBe(2.5);
		expect(rubberBand(1, 1)).toBeCloseTo(0.35);
	});
});

describe('DragTracker', () => {
	it('locks the axis after 8 px', () => {
		const t = new DragTracker();
		t.start(0, 0, 0);
		t.move(5, 3, 10);
		expect(t.axis()).toBeNull();
		t.move(9, 4, 20);
		expect(t.axis()).toBe('x');
		t.move(9, 60, 30);
		expect(t.axis()).toBe('x');

		const v = new DragTracker();
		v.start(0, 0, 0);
		v.move(2, -10, 10);
		expect(v.axis()).toBe('y');
		expect(v.dy).toBe(-10);
	});

	it('measures velocity over the last 100 ms', () => {
		const t = new DragTracker();
		t.start(0, 0, 0);
		t.move(10, 0, 400);
		t.move(110, 0, 500);
		expect(t.velocityX()).toBeCloseTo(1);
		const still = new DragTracker();
		still.start(0, 0, 0);
		expect(still.velocityX()).toBe(0);
	});
});

describe('WheelStepper', () => {
	it('emits one step per trackpad gesture, and another after silence', () => {
		const w = new WheelStepper();
		const out: number[] = [];
		for (let i = 0; i < 20; i++) out.push(w.push(12, 1, i * 16));
		expect(out.filter((s) => s !== 0)).toEqual([1]);
		// Momentum tail keeps arriving: still suppressed.
		expect(w.push(4, 0, 20 * 16 + 100)).toBe(0);
		// Silence, then a new gesture the other way.
		const later = 20 * 16 + 100 + 400;
		const next: number[] = [];
		for (let i = 0; i < 10; i++) next.push(w.push(-15, 0, later + i * 16));
		expect(next.filter((s) => s !== 0)).toEqual([-1]);
	});

	it('ignores mostly-vertical scrolling and small nudges', () => {
		const w = new WheelStepper();
		expect(w.push(5, 80, 0)).toBe(0);
		expect(w.push(20, 0, 500)).toBe(0);
		expect(w.push(20, 0, 1000)).toBe(0);
	});
});

describe('StripTrack', () => {
	// A 400 px card, another 400 px card, then a full-width one (1156 px), 24 px apart.
	const track = new StripTrack([424, 802], 600);

	it('turns a position into pixels step by step, each step its own length', () => {
		expect([0, 1, 1.5, 2].map((p) => track.toPx(p))).toEqual([0, 424, 825, 1226]);
	});

	it('runs on past either end at that end’s step', () => {
		expect(track.toPx(-0.5)).toBe(-212);
		expect(track.toPx(2.5)).toBe(1627);
	});

	it('turns pixels back into the same position', () => {
		for (const p of [-0.5, 0, 0.3, 1, 1.75, 2, 2.4]) expect(track.toPosition(track.toPx(p))).toBeCloseTo(p);
	});

	it('gives the length of the step a position is in', () => {
		expect([-1, 0.2, 1.2, 5].map((p) => track.stepAt(p))).toEqual([424, 424, 802, 802]);
	});

	it('with fewer than two slots, steps by the fallback pitch', () => {
		const one = new StripTrack([], 600);
		expect(one.toPx(0.5)).toBe(300);
		expect(one.toPosition(-300)).toBe(-0.5);
		expect(one.stepAt(0)).toBe(600);
	});
});
