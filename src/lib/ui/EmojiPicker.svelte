<script lang="ts">
	import { onMount, tick } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import { GROUPS, loadEmoji, pushRecent, recents, searchEmoji, type EmojiItem } from '#lib/util/emoji.js';

	interface Props {
		/** The emoji set now, if any: offers "Remove emoji". */
		value?: string;
		/** What the emoji is for, e.g. "Games". */
		target: string;
		/** Where to open: the element's corner it belongs to. */
		x: number;
		y: number;
		/** An emoji, or undefined to remove it. */
		onPick: (emoji: string | undefined) => void;
		onClose: () => void;
	}
	let { value, target, x, y, onPick, onClose }: Props = $props();

	const COLS = 8;
	const MAX_RESULTS = 160;
	const id = $props.id();

	let dialog: HTMLDialogElement;
	let items = $state.raw<EmojiItem[] | null>(null);
	let failed = $state(false);
	let query = $state('');
	let active = $state({ row: 0, col: 0 });
	let left = $state<number | undefined>(undefined);
	let top = $state<number | undefined>(undefined);
	const recent = recents();

	interface Section {
		key: string;
		label: string;
		items: { emoji: string; label: string }[];
	}

	const byEmoji = $derived(new Map((items ?? []).map((i) => [i.emoji, i])));
	const sections = $derived.by<Section[]>(() => {
		if (!items) return [];
		if (query.trim()) {
			const found = searchEmoji(items, query).slice(0, MAX_RESULTS);
			return [{ key: 'results', label: 'Results', items: found }];
		}
		const out: Section[] = [];
		const recentItems = recent.map((e) => byEmoji.get(e) ?? { emoji: e, label: e });
		if (recentItems.length) out.push({ key: 'recent', label: 'Recently used', items: recentItems });
		for (const g of GROUPS) out.push({ key: `g${g.id}`, label: g.label, items: items.filter((i) => i.group === g.id) });
		return out;
	});
	/** Every row of every section, for arrow keys that cross sections. */
	const rows = $derived(
		sections.flatMap((s) =>
			Array.from({ length: Math.ceil(s.items.length / COLS) }, (_, r) => ({ section: s.key, items: s.items.slice(r * COLS, r * COLS + COLS) }))
		)
	);
	const rowStart = $derived.by(() => {
		const starts = new Map<string, number>();
		let n = 0;
		for (const s of sections) {
			starts.set(s.key, n);
			n += Math.ceil(s.items.length / COLS);
		}
		return starts;
	});

	onMount(() => {
		const compact = matchMedia('(max-width: 640px)').matches;
		const width = Math.min(360, innerWidth - 16);
		const height = Math.min(420, innerHeight - 16);
		// Compact screens get a bottom sheet (CSS); larger ones open by the item, kept on screen.
		if (!compact) {
			left = Math.max(8, Math.min(x, innerWidth - width - 8));
			top = y + height + 8 > innerHeight ? Math.max(8, innerHeight - height - 8) : y;
		}
		dialog.showModal();
		loadEmoji().then(
			(list) => (items = list),
			() => (failed = true)
		);
	});

	// A new search starts at the first result.
	$effect(() => {
		void query;
		active = { row: 0, col: 0 };
	});

	function cellId(row: number, col: number) {
		return `${id}-c${row}-${col}`;
	}

	async function moveTo(row: number, col: number) {
		if (!rows.length) return;
		const r = Math.max(0, Math.min(row, rows.length - 1));
		const c = Math.max(0, Math.min(col, rows[r].items.length - 1));
		active = { row: r, col: c };
		await tick();
		document.getElementById(cellId(r, c))?.focus();
	}

	function ongridkey(e: KeyboardEvent) {
		const { row, col } = active;
		switch (e.key) {
			case 'ArrowRight':
				if (col + 1 < rows[row].items.length) moveTo(row, col + 1);
				else moveTo(row + 1, 0);
				break;
			case 'ArrowLeft':
				if (col > 0) moveTo(row, col - 1);
				else if (row > 0) moveTo(row - 1, COLS - 1);
				break;
			case 'ArrowDown':
				moveTo(row + 1, col);
				break;
			case 'ArrowUp':
				if (row === 0) document.getElementById(`${id}-search`)?.focus();
				else moveTo(row - 1, col);
				break;
			case 'Home':
				moveTo(e.ctrlKey ? 0 : row, 0);
				break;
			case 'End':
				moveTo(e.ctrlKey ? rows.length - 1 : row, COLS - 1);
				break;
			default:
				return;
		}
		e.preventDefault();
	}

	function onsearchkey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && rows.length) {
			e.preventDefault();
			moveTo(active.row, active.col);
		} else if (e.key === 'Enter' && rows.length) {
			e.preventDefault();
			pick(rows[0].items[0].emoji);
		}
	}

	function jump(key: string) {
		const start = rowStart.get(key);
		if (start === undefined) return;
		document.getElementById(`${id}-${key}`)?.scrollIntoView({ block: 'start' });
		moveTo(start, 0);
	}

	function pick(emoji: string | undefined) {
		if (emoji) pushRecent(emoji);
		onPick(emoji);
		dialog.close();
	}
</script>

<dialog bind:this={dialog} class="picker" aria-labelledby="{id}-title" style:left={left === undefined ? undefined : `${left}px`} style:top={top === undefined ? undefined : `${top}px`} onclose={onClose}>
	<header>
		<h2 id="{id}-title" class="visually-hidden">Choose an emoji for {target}</h2>
		<input id="{id}-search" type="search" bind:value={query} aria-label="Search emoji" placeholder="Search emoji" autocomplete="off" spellcheck="false" onkeydown={onsearchkey} />
		<button type="button" class="btn quiet small close" aria-label="Close" onclick={() => dialog.close()}><X size={18} aria-hidden="true" /></button>
	</header>

	{#if value}
		<button type="button" class="remove" onclick={() => pick(undefined)}><span class="current" aria-hidden="true">{value}</span> Remove emoji</button>
	{/if}

	{#if !query.trim() && items}
		<nav class="groups" aria-label="Emoji groups">
			{#each sections as s (s.key)}
				<button type="button" aria-label={s.label} title={s.label} onclick={() => jump(s.key)}>
					<span aria-hidden="true">{s.key === 'recent' ? '🕘' : (GROUPS.find((g) => `g${g.id}` === s.key)?.icon ?? '')}</span>
				</button>
			{/each}
		</nav>
	{/if}

	<div class="body">
		{#if failed}
			<p class="note" role="alert">Emoji couldn’t load. Check your connection and try again.</p>
		{:else if !items}
			<p class="note">Loading emoji…</p>
		{:else if sections[0]?.items.length === 0 || sections.length === 0}
			<p class="note">No emoji match “{query.trim()}”.</p>
		{:else}
			{#each sections as s (s.key)}
				{@const start = rowStart.get(s.key) ?? 0}
				<h3 id="{id}-{s.key}">{s.label}</h3>
				<div class="grid" role="grid" aria-label={s.label} tabindex="-1" onkeydown={ongridkey}>
					{#each rows.slice(start, start + Math.ceil(s.items.length / COLS)) as row, r (start + r)}
						<div class="row" role="row">
							{#each row.items as item, c (item.emoji)}
								{@const isActive = active.row === start + r && active.col === c}
								<button
									id={cellId(start + r, c)}
									type="button"
									role="gridcell"
									class="cell"
									aria-label={item.label}
									aria-selected={item.emoji === value}
									tabindex={isActive ? 0 : -1}
									onfocus={() => (active = { row: start + r, col: c })}
									onclick={() => pick(item.emoji)}>{item.emoji}</button
								>
							{/each}
						</div>
					{/each}
				</div>
			{/each}
		{/if}
	</div>
</dialog>

<style>
	.picker {
		position: fixed;
		inset: auto;
		display: flex;
		flex-direction: column;
		width: min(360px, calc(100vw - 16px));
		height: min(420px, calc(100dvh - 16px));
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-card);
		background: var(--surface-raised);
		box-shadow: var(--shadow-lift);
		overflow: hidden;
	}
	.picker:not([open]) {
		display: none;
	}
	.picker::backdrop {
		background: transparent;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-2) var(--space-2) var(--space-3);
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: 40px;
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface);
	}
	input:focus {
		border-color: var(--accent);
		outline: none;
	}
	.close {
		width: 40px;
		padding: 0;
	}
	.remove {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 var(--space-3) var(--space-2);
		padding: var(--space-1) var(--space-3);
		min-height: 36px;
		border: 1.5px solid var(--line);
		border-radius: var(--radius-pill);
		background: none;
		align-self: flex-start;
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--danger);
	}
	.current {
		font-size: 1.1rem;
	}
	.groups {
		display: flex;
		gap: 2px;
		padding: 0 var(--space-2) var(--space-1);
		border-bottom: 1px solid var(--line);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.groups button {
		flex: none;
		width: 34px;
		height: 34px;
		border: 0;
		border-radius: 8px;
		background: none;
		font-size: 1.1rem;
		filter: grayscale(0.6);
	}
	.groups button:hover {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
		filter: none;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 var(--space-2) var(--space-3);
		overscroll-behavior: contain;
	}
	h3 {
		position: sticky;
		top: 0;
		margin: 0;
		padding: var(--space-2) var(--space-1) var(--space-1);
		background: var(--surface-raised);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.grid:focus {
		outline: none;
	}
	.row {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
	}
	.cell {
		aspect-ratio: 1;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: none;
		font-size: 1.45rem;
		line-height: 1;
		font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
	}
	.cell:hover {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
	.cell:focus-visible {
		outline-offset: -2px;
	}
	.cell[aria-selected='true'] {
		background: var(--accent-soft);
	}
	.note {
		margin: var(--space-6) var(--space-3);
		text-align: center;
		color: var(--muted);
	}
	@media (max-width: 640px) {
		.picker {
			inset: auto 0 0 0;
			width: 100vw;
			height: min(60dvh, 480px);
			border-radius: var(--radius-card) var(--radius-card) 0 0;
			padding-bottom: var(--safe-bottom);
		}
		.picker::backdrop {
			background: var(--scrim);
		}
	}
</style>
