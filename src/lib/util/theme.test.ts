import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTheme, THEME_KEY } from './theme.svelte';

type Listener = (e: { matches: boolean }) => void;

function fakeMatchMedia(initial: boolean) {
	const listeners = new Set<Listener>();
	const mql = {
		matches: initial,
		addEventListener: (_: string, fn: Listener) => listeners.add(fn),
		removeEventListener: (_: string, fn: Listener) => listeners.delete(fn)
	};
	return {
		matchMedia: vi.fn(() => mql),
		set(matches: boolean) {
			mql.matches = matches;
			for (const fn of listeners) fn({ matches });
		}
	};
}

describe('theme', () => {
	beforeEach(() => {
		localStorage.clear();
		delete document.documentElement.dataset.theme;
	});

	it('system preference follows matchMedia', () => {
		const media = fakeMatchMedia(true);
		const theme = createTheme({ matchMedia: media.matchMedia as never, storage: localStorage, root: document.documentElement });
		expect(theme.preference).toBe('system');
		expect(theme.resolved).toBe('dark');
		expect(document.documentElement.dataset.theme).toBe('dark');
		media.set(false);
		expect(theme.resolved).toBe('light');
		expect(document.documentElement.dataset.theme).toBe('light');
	});

	it('explicit preference overrides and persists', () => {
		const media = fakeMatchMedia(true);
		const theme = createTheme({ matchMedia: media.matchMedia as never, storage: localStorage, root: document.documentElement });
		theme.setPreference('light');
		expect(theme.resolved).toBe('light');
		expect(localStorage.getItem(THEME_KEY)).toBe('light');
		expect(document.documentElement.dataset.theme).toBe('light');
		media.set(true);
		expect(theme.resolved).toBe('light');

		const again = createTheme({ matchMedia: media.matchMedia as never, storage: localStorage, root: document.documentElement });
		expect(again.preference).toBe('light');

		again.setPreference('system');
		expect(localStorage.getItem(THEME_KEY)).toBeNull();
		expect(again.resolved).toBe('dark');
	});

	it('ignores a corrupt stored value', () => {
		localStorage.setItem(THEME_KEY, 'purple');
		const media = fakeMatchMedia(false);
		const theme = createTheme({ matchMedia: media.matchMedia as never, storage: localStorage, root: document.documentElement });
		expect(theme.preference).toBe('system');
		expect(theme.resolved).toBe('light');
	});
});
