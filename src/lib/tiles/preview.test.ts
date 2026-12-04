import { describe, expect, it } from 'vitest';
import { pickPreview } from './preview';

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
