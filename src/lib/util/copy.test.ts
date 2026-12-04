import { describe, expect, it } from 'vitest';
import { deletePageTitle, removeTileTitle } from './copy';

describe('deletePageTitle', () => {
	it('names the page and counts its tiles', () => {
		expect(deletePageTitle('Games', 7)).toBe('Delete ‘Games’ and its 7 tiles?');
		expect(deletePageTitle('Work', 1)).toBe('Delete ‘Work’ and its 1 tile?');
	});
	it('leaves the count out for an empty page', () => {
		expect(deletePageTitle('Empty', 0)).toBe('Delete ‘Empty’?');
	});
});

describe('removeTileTitle', () => {
	it('names the tile and the page', () => {
		expect(removeTileTitle('Minesweeper', 'Games')).toBe('Remove ‘Minesweeper’ from Games?');
	});
});
