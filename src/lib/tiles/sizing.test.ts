import { describe, expect, it } from 'vitest';
import { aspectOf, frameRequest, frameScale } from './sizing';

describe('aspectOf', () => {
	it('prefers the settled size, then declared sizing, then a screenshot, then the fallback', () => {
		const sizing = { width: 400, height: 300 };
		const screenshots = [{ width: 1600 }, { width: 1200, height: 675 }];
		expect(aspectOf({ sizing, screenshots, settled: { width: 500, height: 500 } }, 2)).toBe(1);
		expect(aspectOf({ sizing, screenshots }, 2)).toBeCloseTo(4 / 3);
		expect(aspectOf({ screenshots }, 2)).toBeCloseTo(16 / 9);
		expect(aspectOf({}, 2)).toBe(2);
	});

	it('ignores the settled size for content-height tiles', () => {
		expect(aspectOf({ sizing: { width: 600, height: 800, fit: 'height' }, settled: { width: 600, height: 4000 } }, 1)).toBe(0.75);
	});

	it('sanitises nonsense: zero, negative, NaN and extreme declared sizes', () => {
		expect(aspectOf({ sizing: { width: 0, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: -10, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: NaN, height: 300 } }, 1.5)).toBe(1.5);
		expect(aspectOf({ sizing: { width: 3000, height: 100 } }, 1.5)).toBe(20);
		expect(aspectOf({ sizing: { width: 100, height: 3000 } }, 1.5)).toBe(1 / 20);
		expect(aspectOf({ settled: { width: 0, height: 0 } }, 1.5)).toBe(1.5);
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

describe('frameScale', () => {
	it('scales a frame up or down to fill its box', () => {
		expect(frameScale({ width: 720, height: 720 }, { width: 360, height: 360 })).toBe(2);
		expect(frameScale({ width: 400, height: 300 }, { width: 800, height: 600 })).toBe(0.5);
	});
	it('never returns less than 0.05 or a non-finite value', () => {
		expect(frameScale({ width: 10, height: 10 }, { width: 10000, height: 10000 })).toBe(0.05);
		expect(frameScale({ width: 100, height: 100 }, { width: 0, height: 0 })).toBe(1);
	});
});
