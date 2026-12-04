import { describe, expect, it } from 'vitest';
import { pickPreview, safeColour } from './preview';

describe('pickPreview', () => {
	const shots = [
		{ url: 'wide', width: 1600, height: 900 },
		{ url: 'square', width: 800, height: 800 },
		{ url: 'tall', width: 600, height: 1000 }
	];

	it('picks the screenshot closest in aspect', () => {
		expect(pickPreview({ screenshots: shots }, 16 / 9)).toEqual({ kind: 'screenshot', url: 'wide' });
		expect(pickPreview({ screenshots: shots }, 1.1)).toEqual({ kind: 'screenshot', url: 'square' });
		expect(pickPreview({ screenshots: shots }, 0.5)).toEqual({ kind: 'screenshot', url: 'tall' });
	});

	it('counts screenshots of unknown size as distance 1', () => {
		expect(pickPreview({ screenshots: [{ url: 'unknown' }, { url: 'far', width: 100, height: 1000 }] }, 4)).toEqual({
			kind: 'screenshot',
			url: 'unknown'
		});
		expect(pickPreview({ screenshots: [{ url: 'unknown' }] }, 1)).toEqual({ kind: 'screenshot', url: 'unknown' });
	});

	it('falls back to the icon, then a glyph', () => {
		expect(pickPreview({ screenshots: [], iconUrl: 'icon' }, 1)).toEqual({ kind: 'icon', url: 'icon' });
		expect(pickPreview({ screenshots: [] }, 1)).toEqual({ kind: 'glyph' });
		expect(pickPreview({ screenshots: shots }, NaN).kind).toBe('screenshot');
	});
});


describe('safeColour', () => {
	it('accepts hex and plain named colours', () => {
		expect(safeColour('#fff')).toBe('#fff');
		expect(safeColour('#1E3FCF')).toBe('#1E3FCF');
		expect(safeColour('#11223344')).toBe('#11223344');
		expect(safeColour('rebeccapurple')).toBe('rebeccapurple');
	});

	it('rejects anything that could escape a style value', () => {
		expect(safeColour('red; background: url(https://evil)')).toBeUndefined();
		expect(safeColour('url(x)')).toBeUndefined();
		expect(safeColour('#12')).toBeUndefined();
		expect(safeColour('expression(alert(1))')).toBeUndefined();
		expect(safeColour(42)).toBeUndefined();
		expect(safeColour(undefined)).toBeUndefined();
	});
});
