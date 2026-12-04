import { describe, expect, it } from 'vitest';
import { targetIndex } from './sortable';

// Three items 40 wide with 10 between: midpoints 20, 70, 120.
const MIDS = [20, 70, 120];

describe('targetIndex', () => {
	it('stays put until the pointer passes a neighbour’s midpoint', () => {
		expect(targetIndex(MIDS, 20, 0)).toBe(0);
		expect(targetIndex(MIDS, 69, 0)).toBe(0);
		expect(targetIndex(MIDS, 71, 1)).toBe(1);
	});
	it('moves forward past each midpoint crossed', () => {
		expect(targetIndex(MIDS, 71, 0)).toBe(1);
		expect(targetIndex(MIDS, 121, 0)).toBe(2);
		expect(targetIndex(MIDS, 5000, 0)).toBe(2);
	});
	it('moves back past each midpoint crossed', () => {
		expect(targetIndex(MIDS, 119, 2)).toBe(2);
		expect(targetIndex(MIDS, 69, 2)).toBe(1);
		expect(targetIndex(MIDS, 19, 2)).toBe(0);
		expect(targetIndex(MIDS, -5000, 1)).toBe(0);
	});
	it('handles a single item and an empty list', () => {
		expect(targetIndex([20], 500, 0)).toBe(0);
		expect(targetIndex([], 500, 0)).toBe(0);
	});
});
