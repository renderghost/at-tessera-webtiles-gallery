import { describe, expect, it } from 'vitest';
import { aspectOf, fitTile, frameRequest, hasDeclaredSize, placeTile, roomFor, stageZoom } from './sizing';

describe('aspectOf', () => {
	it('prefers declared sizing, then a screenshot, then the fallback', () => {
		const sizing = { width: 400, height: 300 };
		const screenshots = [{ width: 1600 }, { width: 1200, height: 675 }];
		expect(aspectOf({ sizing, screenshots }, 2)).toBeCloseTo(4 / 3);
		expect(aspectOf({ screenshots }, 2)).toBeCloseTo(16 / 9);
		expect(aspectOf({}, 2)).toBe(2);
	});

	it('sanitises nonsense: zero, negative, NaN and extreme declared sizes', () => {
		expect(aspectOf({ sizing: { width: 0, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: -10, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: NaN, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: 3000, height: 100 } }, 1.5)).toBe(20);
		expect(aspectOf({ sizing: { width: 100, height: 3000 } }, 1.5)).toBe(1 / 20);
		expect(aspectOf({ screenshots: [{ width: 0, height: 0 }] }, 1.5)).toBe(1.5);
	});
});

describe('frameRequest', () => {
	const box = { width: 800, height: 600 };

	it('fixes a declared dimension that has no range and does not fit content', () => {
		expect(frameRequest(box, { width: 360, height: 360 })).toEqual({
			limits: { minWidth: 360, maxWidth: 360, minHeight: 360, maxHeight: 360 },
			want: { width: 360, height: 360 }
		});
	});

	it('offers the box clamped to a declared range, never below the minimum', () => {
		expect(frameRequest(box, { minWidth: 300, maxWidth: 700, minHeight: 650 })).toEqual({
			limits: { minWidth: 300, maxWidth: 700, minHeight: 650 },
			want: { width: 700, height: 650 }
		});
	});

	it('uses the 48 px floor when nothing is declared', () => {
		expect(frameRequest(box)).toEqual({ limits: { minWidth: 48, minHeight: 48 }, want: { width: 800, height: 600 } });
	});

	it('caps a content-height tile at the box height', () => {
		expect(frameRequest(box, { width: 600, height: 800, fit: 'height' })).toEqual({
			limits: { minWidth: 600, maxWidth: 600, minHeight: 48, maxHeight: 600 },
			want: { width: 600, height: 600 }
		});
	});

	it('keeps max at least min when a manifest has them backwards', () => {
		expect(frameRequest(box, { minWidth: 500, maxWidth: 200 }).limits).toMatchObject({ minWidth: 500, maxWidth: 500 });
	});
});

describe('stageZoom', () => {
	// The tile loader measures a frame as drawn, zoom included, so above 1 it mistakes every settle for a
	// resize, guards the tile against clicks and tells it its size on screen. Until it measures the frame's
	// own size, every stage draws at 1.
	it('stays at 1 on every stage while the tile loader measures frames as drawn', () => {
		expect(stageZoom({ width: 1000, height: 600 })).toBe(1);
		expect(stageZoom({ width: 1600, height: 920 })).toBe(1);
		expect(stageZoom({ width: 2400, height: 1400 })).toBe(1);
		expect(stageZoom({ width: 100, height: NaN })).toBe(1);
	});
});

describe('roomFor', () => {
	it('offers a tile that can resize its box in its own pixels at the zoom', () => {
		const zone = { width: 1600, height: 920 };
		const room = roomFor(16 / 9, zone, 1.15);
		expect(room.width).toBeCloseTo(Math.min(920 * (16 / 9), 1600) / 1.15, 5);
		expect(room.height).toBeCloseTo(800, 5);
		expect(roomFor(4, zone, 1.15).width).toBeCloseTo(1600 / 1.15, 5);
	});
});

describe('fitTile', () => {
	const zone = { width: 1600, height: 920 };
	const z = 1.15;

	it('fills its box exactly when the tile took the room it was offered', () => {
		const room = roomFor(16 / 9, zone, z);
		const fit = fitTile(room, zone, z);
		expect(fit.scale).toBeCloseTo(z, 5);
		expect(fit.box.width).toBeCloseTo(room.width * z, 5);
		expect(fit.box.height).toBe(920);
		expect(fit.scrolls).toBe(false);
	});

	it('draws a small fixed tile at the zoom, centred in a full-height box', () => {
		const fit = fitTile({ width: 560, height: 400 }, zone, z);
		expect(fit.scale).toBeCloseTo(1.15, 5);
		expect(fit.box.width).toBeCloseTo(644, 5);
		expect(fit.box.height).toBe(920);
		expect(fit.view.width).toBe(560);
		expect(fit.view.height).toBeCloseTo(800, 5);
		expect(fit.frame).toEqual({ width: 560, height: 400 });
		expect(fit.scrolls).toBe(false);
	});

	it('draws a tall fixed tile at the zoom, and it scrolls', () => {
		const fit = fitTile({ width: 400, height: 1336 }, zone, z);
		expect(fit.scale).toBeCloseTo(1.15, 5);
		expect(fit.box.width).toBeCloseTo(460, 5);
		expect(fit.box.height).toBe(920);
		expect(fit.view.height).toBeCloseTo(800, 5);
		expect(fit.scrolls).toBe(true);
	});

	it('scales a tile wider than the stage at the zoom to fit the width', () => {
		const wide = fitTile({ width: 1600, height: 400 }, { width: 1200, height: 920 }, z);
		expect(wide.scale).toBeCloseTo(0.75, 5);
		expect(wide.box.width).toBeCloseTo(1200, 5);
		expect(wide.box.height).toBe(920);
		expect(wide.scrolls).toBe(false);
		expect(fitTile({ width: 560, height: 400 }, { width: 350, height: 600 }, 1).scale).toBeCloseTo(0.625, 5);
	});

	it('widens a scrolling tile’s window by the scroll bar, so the bar sits beside the tile', () => {
		const fit = fitTile({ width: 400, height: 1336 }, { width: 1600, height: 920 }, 1.15, 15);
		expect(fit.scrolls).toBe(true);
		expect(fit.view.width).toBe(415);
		expect(fit.frame.width).toBe(400);
		expect(fit.box.width).toBeCloseTo(415 * 1.15);
		// No scroll, no bar.
		expect(fitTile({ width: 560, height: 400 }, { width: 1600, height: 920 }, 1.15, 15).view.width).toBe(560);
	});

	it('fits a scrolling tile and its scroll bar to a narrow stage', () => {
		const fit = fitTile({ width: 400, height: 1336 }, { width: 350, height: 600 }, 1, 15);
		expect(fit.box.width).toBeCloseTo(350);
		expect(fit.scale).toBeCloseTo(350 / 415);
	});

	it('falls back to the zone for a frame that makes no sense', () => {
		for (const frame of [{ width: 0, height: 400 }, { width: NaN, height: 400 }, { width: 400, height: -1 }]) {
			const fit = fitTile(frame, zone, z);
			expect(fit.scale).toBe(1);
			expect(fit.box).toEqual(zone);
			expect(fit.scrolls).toBe(false);
		}
	});
});

describe('placeTile', () => {
	const card = { width: 1220, height: 700 };
	const locked = (w: number, h: number) => ({ minWidth: w, maxWidth: w, minHeight: h, maxHeight: h });

	it('Fill offers a sized tile the card, locked, with nothing to scroll', () => {
		expect(placeTile('fill', { width: 800, height: 450 }, card)).toEqual({
			run: card,
			limits: locked(1220, 700),
			scrollX: false,
			scrollY: false
		});
	});

	it('Fill offers a tile with no declared size the card', () => {
		expect(placeTile('fill', undefined, card).run).toEqual(card);
		expect(placeTile(undefined, undefined, card).run).toEqual(card);
	});

	it('Fill keeps the card within a declared range', () => {
		const p = placeTile('fill', { minWidth: 200, maxWidth: 600, minHeight: 100, maxHeight: 300 }, card);
		expect(p.run).toEqual({ width: 600, height: 300 });
		expect(p.limits).toEqual(locked(600, 300));
		expect([p.scrollX, p.scrollY]).toEqual([false, false]);
	});

	it('Fill with a minimum bigger than the card scrolls on that axis', () => {
		const p = placeTile('fill', { minHeight: 900 }, card);
		expect(p.run).toEqual({ width: 1220, height: 900 });
		expect([p.scrollX, p.scrollY]).toEqual([false, true]);
	});

	it('Actual size runs at the declared size, locked', () => {
		const p = placeTile('actual', { width: 360, height: 300 }, card);
		expect(p.run).toEqual({ width: 360, height: 300 });
		expect(p.limits).toEqual(locked(360, 300));
		expect([p.scrollX, p.scrollY]).toEqual([false, false]);
	});

	it('Actual size bigger than the card scrolls on each axis it overflows', () => {
		expect(placeTile('actual', { width: 1600, height: 1000 }, card)).toMatchObject({ scrollX: true, scrollY: true });
		expect(placeTile('actual', { width: 720, height: 1500 }, card)).toMatchObject({ scrollX: false, scrollY: true });
	});

	it('Actual size without a usable declared size is Fill', () => {
		expect(placeTile('actual', undefined, card).run).toEqual(card);
		expect(placeTile('actual', { width: -5, height: Number.NaN }, card).run).toEqual(card);
	});

	it('Fit shows at Actual size until it ships', () => {
		expect(placeTile('fit', { width: 360, height: 300 }, card)).toEqual(placeTile('actual', { width: 360, height: 300 }, card));
	});

	it('never offers less than the 48 px floor', () => {
		expect(placeTile('fill', undefined, { width: 10, height: 0 }).run).toEqual({ width: 48, height: 48 });
	});
});

describe('hasDeclaredSize', () => {
	it('is true only for a positive declared width and height', () => {
		expect(hasDeclaredSize({ width: 360, height: 300 })).toBe(true);
		expect(hasDeclaredSize({ width: 360 })).toBe(false);
		expect(hasDeclaredSize({ width: 0, height: 300 })).toBe(false);
		expect(hasDeclaredSize({ minWidth: 200, maxWidth: 600 })).toBe(false);
		expect(hasDeclaredSize(undefined)).toBe(false);
	});
});
