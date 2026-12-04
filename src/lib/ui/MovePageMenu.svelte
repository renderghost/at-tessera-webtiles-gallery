<script lang="ts">
	import type { Page } from '#lib/gallery/model.js';
	import { graphemes } from '#lib/util/graphemes.js';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';

	interface Props {
		/** The tile being moved: its name, its uri and the page it's on. */
		name: string;
		uri: string;
		from: string;
		pages: Page[];
		x: number;
		y: number;
		onMove: (toRkey: string) => void;
		onClose: (restoreFocus: boolean) => void;
	}
	let { name, uri, from, pages, x, y, onMove, onClose }: Props = $props();

	// The other pages; one that already has the tile is shown but refused (spec §5.3: a tile once per page).
	const items = $derived.by<MenuItem[]>(() => {
		// Captured now: an item's action runs once the menu (and its props) have gone.
		const move = onMove;
		return pages
			.filter((p) => p.rkey !== from)
			.map((p) => {
				const rkey = p.rkey;
				const has = p.tiles.some((t) => t.uri === uri);
				return {
					label: p.name,
					glyph: p.emoji ?? (graphemes(p.name.trim())[0] ?? '·').toLocaleUpperCase(),
					disabled: has,
					note: has ? 'Already there' : undefined,
					action: () => move(rkey)
				};
			});
	});
</script>

<ContextMenu {items} label="Move {name} to" {x} {y} {onClose} />
