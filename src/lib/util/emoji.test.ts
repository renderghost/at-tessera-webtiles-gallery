import { beforeEach, describe, expect, it } from 'vitest';
import { RECENTS_KEY, loadEmoji, newestSupported, pushRecent, recents, searchEmoji, withinVersion } from './emoji';

describe('loadEmoji', () => {
	it('loads each emoji once, without skin-tone variants or components', async () => {
		const items = await loadEmoji();
		expect(items.length).toBeGreaterThan(1500);
		expect(items.some((i) => i.emoji === '👍')).toBe(true);
		expect(items.some((i) => i.emoji === '👍🏻')).toBe(false);
		expect(items.some((i) => i.group === 2)).toBe(false);
		expect(await loadEmoji()).toBe(items);
	});
});

describe('emoji the device can draw', () => {
	it('finds the newest Emoji version whose canary renders', () => {
		const missing = new Set(['🫫', '🫪']);
		expect(newestSupported((e) => !missing.has(e))).toBe(16);
		expect(newestSupported(() => true)).toBe(18);
	});
	it('falls back to Emoji 5 when no canary renders', () => {
		expect(newestSupported(() => false)).toBe(5);
	});
	it('keeps every emoji when the browser cannot tell', () => {
		expect(newestSupported(undefined)).toBe(Infinity);
	});
	it('drops emoji newer than the device draws', async () => {
		const items = withinVersion(await loadEmoji(), 16);
		expect(items.some((i) => i.emoji === '🫫')).toBe(false);
		expect(items.some((i) => i.emoji === '🫩')).toBe(true);
		expect(items.some((i) => i.emoji === '🐦‍🔥')).toBe(true);
	});
});

describe('searchEmoji', () => {
	it("search finds 🎮 for 'game'", async () => {
		expect(searchEmoji(await loadEmoji(), 'game').map((i) => i.emoji)).toContain('🎮');
	});
	it('matches shortcodes', async () => {
		expect(searchEmoji(await loadEmoji(), 'video_game')[0].emoji).toBe('🎮');
	});
	it('puts a whole-label match first, ignoring case and spaces', async () => {
		expect(searchEmoji(await loadEmoji(), '  Video Game ')[0].emoji).toBe('🎮');
	});
	it('returns nothing for an empty query', async () => {
		expect(searchEmoji(await loadEmoji(), '   ')).toEqual([]);
	});
});

describe('recents', () => {
	beforeEach(() => localStorage.clear());

	it('recents dedupe and cap at 24', () => {
		for (let i = 0; i < 30; i++) pushRecent(String.fromCodePoint(0x1f600 + i));
		pushRecent('😀');
		const list = recents();
		expect(list).toHaveLength(24);
		expect(list[0]).toBe('😀');
		expect(new Set(list).size).toBe(24);
	});

	it('survives junk in storage', () => {
		localStorage.setItem(RECENTS_KEY, '{not json');
		expect(recents()).toEqual([]);
		localStorage.setItem(RECENTS_KEY, JSON.stringify([1, '🎮', 'not an emoji']));
		expect(recents()).toEqual(['🎮']);
		// Written twice by another tab or an older version: the picker keys its cells by emoji.
		localStorage.setItem(RECENTS_KEY, JSON.stringify(['🎮', '🎲', '🎮']));
		expect(recents()).toEqual(['🎮', '🎲']);
	});
});
