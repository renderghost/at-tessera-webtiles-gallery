/**
 * Light/dark theme: follows the system unless the person picks one.
 * The choice persists in localStorage and is applied as data-theme on <html>.
 */
export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'tessera:theme';
const QUERY = '(prefers-color-scheme: dark)';
/** Browser chrome colour per theme: the paper token. */
export const THEME_COLOURS: Record<ResolvedTheme, string> = { light: '#EDEBE6', dark: '#0E0E10' };

interface MediaLike {
	matches: boolean;
	addEventListener(type: 'change', fn: (e: { matches: boolean }) => void): void;
}

export interface ThemeDeps {
	matchMedia: (query: string) => MediaLike;
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	root: HTMLElement;
}

function readStored(storage: ThemeDeps['storage']): ThemePreference {
	try {
		const value = storage.getItem(THEME_KEY);
		return value === 'light' || value === 'dark' ? value : 'system';
	} catch {
		return 'system';
	}
}

export function createTheme(deps: ThemeDeps) {
	const media = deps.matchMedia(QUERY);
	let preference = $state<ThemePreference>(readStored(deps.storage));
	let systemDark = $state(media.matches);

	const resolve = (): ResolvedTheme =>
		preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

	const apply = () => {
		const resolved = resolve();
		deps.root.dataset.theme = resolved;
		deps.root.style.colorScheme = resolved;
		for (const meta of deps.root.ownerDocument.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
			meta.content = THEME_COLOURS[resolved];
		}
	};

	media.addEventListener('change', (e) => {
		systemDark = e.matches;
		apply();
	});
	apply();

	return {
		get preference() {
			return preference;
		},
		get resolved(): ResolvedTheme {
			return resolve();
		},
		setPreference(next: ThemePreference) {
			preference = next;
			try {
				if (next === 'system') deps.storage.removeItem(THEME_KEY);
				else deps.storage.setItem(THEME_KEY, next);
			} catch {
				/* storage unavailable (private mode): the choice lasts this session */
			}
			apply();
		}
	};
}

export type Theme = ReturnType<typeof createTheme>;

let instance: Theme | undefined;

/** The app's theme, created on first use in the browser. */
export function useTheme(): Theme {
	instance ??= createTheme({
		matchMedia: (q) => window.matchMedia(q),
		storage: window.localStorage,
		root: document.documentElement
	});
	return instance;
}
