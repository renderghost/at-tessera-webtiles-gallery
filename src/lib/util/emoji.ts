/** Emoji data for the picker (spec §5.4): loaded on first use, searched by name, tags and shortcodes. */
import { isSingleEmoji } from './graphemes';

export interface EmojiItem {
	emoji: string;
	label: string;
	/** Keywords and shortcodes, lower case. */
	tags: string[];
	group: number;
	/** The Emoji version that added it. */
	version: number;
}

/** Emojibase groups, in picker order; 2 ("component": skin tones, hair) is never offered on its own. */
export const GROUPS: { id: number; label: string; icon: string }[] = [
	{ id: 0, label: 'Smileys and emotion', icon: '😀' },
	{ id: 1, label: 'People and body', icon: '👋' },
	{ id: 3, label: 'Animals and nature', icon: '🌿' },
	{ id: 4, label: 'Food and drink', icon: '🍎' },
	{ id: 5, label: 'Travel and places', icon: '🚲' },
	{ id: 6, label: 'Activities', icon: '⚽' },
	{ id: 7, label: 'Objects', icon: '💡' },
	{ id: 8, label: 'Symbols', icon: '❤️' },
	{ id: 9, label: 'Flags', icon: '🏁' }
];

export const RECENTS_KEY = 'tessera:emoji-recents';
const MAX_RECENTS = 24;

interface EmojibaseEmoji {
	emoji: string;
	group?: number;
	hexcode: string;
	label: string;
	order?: number;
	tags?: string[];
	version: number;
}

/** One single-codepoint emoji per Emoji version, newest first: the newest that draws in colour sets the cap. */
const CANARIES: [number, string][] = [
	[18, '🫫'],
	[17, '🫪'],
	[16, '🫩'],
	[15, '🫨'],
	[14, '🫠'],
	[13, '🥲'],
	[12, '🥱'],
	[11, '🥰']
];

/** The newest Emoji version the device draws; Infinity when it can't be told (keep everything). */
export function newestSupported(draws: ((emoji: string) => boolean) | undefined): number {
	if (!draws) return Infinity;
	return CANARIES.find(([, emoji]) => draws(emoji))?.[0] ?? 5;
}

export function withinVersion(items: EmojiItem[], newest: number): EmojiItem[] {
	return newest === Infinity ? items : items.filter((i) => i.version <= newest);
}

/** Whether the emoji draws as a colour glyph: a missing one draws as a monochrome box or nothing. */
function canvasProbe(): ((emoji: string) => boolean) | undefined {
	if (typeof OffscreenCanvas === 'undefined') return undefined;
	const size = 20;
	const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
	if (!ctx) return undefined;
	ctx.font = `${size - 4}px 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`;
	ctx.textBaseline = 'top';
	return (emoji) => {
		ctx.clearRect(0, 0, size, size);
		ctx.fillText(emoji, 0, 0);
		const px = ctx.getImageData(0, 0, size, size).data;
		for (let i = 0; i < px.length; i += 4) {
			if (px[i + 3] > 0 && (Math.abs(px[i] - px[i + 1]) > 16 || Math.abs(px[i + 1] - px[i + 2]) > 16)) return true;
		}
		return false;
	};
}

let loading: Promise<EmojiItem[]> | undefined;

/** Every emoji the device can draw, in Unicode order, without skin tones or components. */
export function loadEmoji(): Promise<EmojiItem[]> {
	loading ??= Promise.all([
		import('emojibase-data/en/data.json'),
		import('emojibase-data/en/shortcodes/emojibase.json')
	]).then(([data, codes]) => {
		const list = (data.default ?? data) as unknown as EmojibaseEmoji[];
		const shortcodes = (codes.default ?? codes) as unknown as Record<string, string | string[]>;
		const all = list
			.filter((e) => e.group !== undefined && e.group !== 2 && isSingleEmoji(e.emoji))
			.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
			.map((e) => {
				const sc = shortcodes[e.hexcode];
				const tags = new Set([...(e.tags ?? []), ...(Array.isArray(sc) ? sc : sc ? [sc] : [])].map((t) => t.toLowerCase()));
				return { emoji: e.emoji, label: e.label, tags: [...tags], group: e.group!, version: e.version };
			});
		return withinVersion(all, newestSupported(canvasProbe()));
	});
	loading.catch(() => (loading = undefined));
	return loading;
}

/** 0 whole label; 1 label word starts with it; 2 a tag or shortcode starts with it; 3 anywhere in the label; -1 none. */
function rank(item: EmojiItem, q: string): number {
	const label = item.label.toLowerCase();
	if (label === q) return 0;
	if (label.split(/[\s:,-]+/).some((w) => w.startsWith(q)) && label.includes(q)) return 1;
	if (item.tags.some((t) => t === q || t.startsWith(q))) return 2;
	if (label.includes(q) || item.tags.some((t) => t.includes(q))) return 3;
	return -1;
}

export function searchEmoji(items: EmojiItem[], query: string): EmojiItem[] {
	const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
	if (!q) return [];
	return items
		.map((item, i) => ({ item, i, r: rank(item, q) }))
		.filter((x) => x.r >= 0)
		.sort((a, b) => a.r - b.r || a.i - b.i)
		.map((x) => x.item);
}

export function recents(): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]');
		if (!Array.isArray(value)) return [];
		const valid = value.filter((v): v is string => typeof v === 'string' && isSingleEmoji(v));
		return [...new Set(valid)].slice(0, MAX_RECENTS);
	} catch {
		return [];
	}
}

export function pushRecent(emoji: string): void {
	if (!isSingleEmoji(emoji)) return;
	const next = [emoji, ...recents().filter((e) => e !== emoji)].slice(0, MAX_RECENTS);
	try {
		localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
	} catch {
		/* storage full or blocked: recents last this session only */
	}
}
