import { describe, expect, it } from 'vitest';
import { graphemeCount, isSingleEmoji, truncateGraphemes } from './graphemes';

describe('graphemes', () => {
	it('counts user-perceived characters', () => {
		expect(graphemeCount('👩🏽‍💻')).toBe(1);
		expect(graphemeCount('café')).toBe(4);
		expect(graphemeCount('')).toBe(0);
	});

	it('recognises a single emoji', () => {
		expect(isSingleEmoji('👩🏽‍💻')).toBe(true);
		expect(isSingleEmoji('🇬🇧')).toBe(true);
		expect(isSingleEmoji('❤️')).toBe(true);
		expect(isSingleEmoji('ab')).toBe(false);
		expect(isSingleEmoji('a')).toBe(false);
		expect(isSingleEmoji('1')).toBe(false);
		expect(isSingleEmoji('🎲🎲')).toBe(false);
		expect(isSingleEmoji('')).toBe(false);
	});

	it('truncates by grapheme, never splitting one', () => {
		expect(truncateGraphemes('👩🏽‍💻abc', 2)).toBe('👩🏽‍💻a');
		expect(truncateGraphemes('short', 10)).toBe('short');
	});
});
