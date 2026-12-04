<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import ArrowBendUpRight from 'phosphor-svelte/lib/ArrowBendUpRight';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import DotsSixVertical from 'phosphor-svelte/lib/DotsSixVertical';
	import Trash from 'phosphor-svelte/lib/Trash';
	import X from 'phosphor-svelte/lib/X';
	import type { Page, TileEntry } from '#lib/gallery/model.js';
	import { MAX_TILES } from '#lib/gallery/schema.js';
	import { announce } from '#lib/util/announce.svelte.js';
	import { graphemes } from '#lib/util/graphemes.js';
	import Announcer from './Announcer.svelte';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import MovePageMenu from './MovePageMenu.svelte';
	import NameField from './NameField.svelte';
	import { sortable } from './sortable.js';

	/**
	 * Organise (§5.4): every page, each opening to its tiles, with a handle and actions on every row.
	 * The fully accessible path: ⌥↑/⌥↓ moves the focused row, and every change is announced.
	 */
	interface Props {
		pages: Page[];
		/** A tile's name as the gallery shows it: its label, else its own name. */
		nameOf: (entry: TileEntry) => string;
		iconOf: (entry: TileEntry) => string | undefined;
		onMovePage: (rkey: string, toIndex: number) => void;
		onRenamePage: (rkey: string, name: string) => void;
		onPageEmoji: (rkey: string, emoji: string | undefined) => void;
		/** Asks first; resolves true once the page is gone. */
		onDeletePage: (rkey: string) => Promise<boolean>;
		onMoveTile: (page: string, id: string, toIndex: number) => void;
		onMoveTileToPage: (from: string, id: string, to: string) => void;
		onRenameTile: (page: string, id: string, label: string) => void;
		onTileEmoji: (page: string, id: string, emoji: string | undefined) => void;
		/** Asks first; resolves true once the tile has left the page. */
		onRemoveTile: (page: string, id: string) => Promise<boolean>;
		onClose: () => void;
	}
	let {
		pages,
		nameOf,
		iconOf,
		onMovePage,
		onRenamePage,
		onPageEmoji,
		onDeletePage,
		onMoveTile,
		onMoveTileToPage,
		onRenameTile,
		onTileEmoji,
		onRemoveTile,
		onClose
	}: Props = $props();

	const id = $props.id();
	let dialog: HTMLDialogElement;
	let done = $state<HTMLButtonElement>();
	let opener: HTMLElement | null = null;
	const open = new SvelteSet<string>();
	const disclosures: Record<string, HTMLButtonElement> = {};
	const emojiButtons: Record<string, HTMLButtonElement> = {};

	onMount(() => {
		opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		dialog.showModal();
	});

	function close() {
		dialog.close();
	}

	function onclose() {
		onClose();
		if (opener?.isConnected) opener.focus();
	}

	const initial = (name: string) => (graphemes(name.trim())[0] ?? '·').toLocaleUpperCase();
	const pageOf = (rkey: string) => pages.find((p) => p.rkey === rkey);

	function toggle(rkey: string) {
		if (open.has(rkey)) open.delete(rkey);
		else open.add(rkey);
	}

	/** ⌥↑ is -1, ⌥↓ is +1; anything else is 0. */
	function altStep(e: KeyboardEvent): -1 | 0 | 1 {
		if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return 0;
		return e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
	}

	/** Runs a move, then puts focus back where it was: a moved row is re-inserted, which drops focus. */
	async function keepFocus(run: () => void) {
		const el = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		run();
		await tick();
		if (el?.isConnected && document.activeElement !== el) el.focus();
	}

	function pageKeys(e: KeyboardEvent, rkey: string, index: number) {
		const step = altStep(e);
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const to = index + step;
		const page = pages[index];
		if (to < 0 || to >= pages.length) {
			announce(`${page.name} is already ${step < 0 ? 'first' : 'last'}`);
			return;
		}
		void keepFocus(() => onMovePage(rkey, to));
	}

	function tileKeys(e: KeyboardEvent, page: Page, entry: TileEntry, index: number) {
		const step = altStep(e);
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const to = index + step;
		if (to < 0 || to >= page.tiles.length) {
			announce(`${nameOf(entry)} is already ${step < 0 ? 'first' : 'last'} on ${page.name}`);
			return;
		}
		void keepFocus(() => onMoveTile(page.rkey, entry.id, to));
	}

	// Dragging a tile onto another page's row moves it there (to the end, as Move to… does).
	let dropHere = $state<{ page: string; refused: boolean } | null>(null);

	function dropTarget(x: number, y: number, from: string): string | undefined {
		const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-page]');
		const rkey = el?.dataset.dropPage;
		return rkey && rkey !== from ? rkey : undefined;
	}

	function dragOver(from: Page, x: number, y: number, id: string) {
		const rkey = dropTarget(x, y, from.rkey);
		const entry = from.tiles.find((t) => t.id === id);
		const target = rkey ? pageOf(rkey) : undefined;
		dropHere = target && entry ? { page: target.rkey, refused: target.tiles.length >= MAX_TILES || target.tiles.some((t) => t.uri === entry.uri) } : null;
	}

	function drop(from: Page, id: string, x: number, y: number): boolean {
		dropHere = null;
		const rkey = dropTarget(x, y, from.rkey);
		const target = rkey ? pageOf(rkey) : undefined;
		const entry = from.tiles.find((t) => t.id === id);
		if (!target || !entry) return false;
		if (target.tiles.some((t) => t.uri === entry.uri)) announce(`${target.name} already has ${nameOf(entry)}`);
		else if (target.tiles.length >= MAX_TILES) announce(`${target.name} is full: ${nameOf(entry)} stays where it is`);
		else onMoveTileToPage(from.rkey, id, target.rkey);
		return true;
	}

	// The emoji picker and Move to… menu open beside the button that asked for them.
	interface Anchor {
		page: string;
		/** A tile's entry id; none for the page itself. */
		tile?: string;
		x: number;
		y: number;
		opener: HTMLElement;
	}
	let picking = $state<Anchor | null>(null);
	let moving = $state<Anchor | null>(null);
	// A handle chosen rather than dragged: its moves, for anyone who can't drag (WCAG 2.5.7).
	let reordering = $state<Anchor | null>(null);

	function anchorAt(el: HTMLElement, page: string, tile?: string, height = 428): Anchor {
		const r = el.getBoundingClientRect();
		const below = r.bottom + 4;
		return { page, tile, opener: el, x: r.left, y: below + height > innerHeight ? Math.max(8, r.top - height) : below };
	}

	function closePicker() {
		const a = picking;
		picking = null;
		if (a?.opener.isConnected) a.opener.focus();
	}

	function closeMoving(restore: boolean) {
		const a = moving;
		moving = null;
		if (restore && a?.opener.isConnected) a.opener.focus();
	}
	function closeReordering(restore: boolean) {
		const a = reordering;
		reordering = null;
		if (restore && a?.opener.isConnected) a.opener.focus();
	}

	const reorderMenu = $derived.by<{ label: string; items: MenuItem[] } | null>(() => {
		const a = reordering;
		const page = a ? pageOf(a.page) : undefined;
		if (!a || !page) return null;
		// Captured now: an item runs once the menu has gone. Focus is back on the handle by then; keepFocus keeps it there.
		const movePage = onMovePage;
		const moveTile = onMoveTile;
		const rkey = page.rkey;
		const step = (at: number, count: number, move: (to: number) => void): MenuItem[] => [
			{ label: 'Move up', icon: ArrowUp, disabled: at <= 0, note: at <= 0 ? 'Already first' : undefined, action: () => void keepFocus(() => move(at - 1)) },
			{ label: 'Move down', icon: ArrowDown, disabled: at >= count - 1, note: at >= count - 1 ? 'Already last' : undefined, action: () => void keepFocus(() => move(at + 1)) }
		];
		if (!a.tile) return { label: `Move ${page.name}`, items: step(pages.indexOf(page), pages.length, (to) => movePage(rkey, to)) };
		const tile = a.tile;
		const entry = page.tiles.find((t) => t.id === tile);
		if (!entry) return null;
		return { label: `Move ${nameOf(entry)}`, items: step(page.tiles.indexOf(entry), page.tiles.length, (to) => moveTile(rkey, tile, to)) };
	});

	/** Bound now: the menu's item runs after the menu, and `moving`, have gone. */
	const moveHere = (from: string, tile: string) => (to: string) => onMoveTileToPage(from, tile, to);

	async function removeTile(page: string, tile: string) {
		const removed = await onRemoveTile(page, tile);
		await tick();
		if (removed || !dialog.contains(document.activeElement)) disclosures[page]?.focus();
	}

	async function deletePage(rkey: string) {
		await onDeletePage(rkey);
		await tick();
		if (!dialog.contains(document.activeElement)) done?.focus();
	}

	const pickingName = $derived.by(() => {
		const a = picking;
		const page = a ? pageOf(a.page) : undefined;
		if (!a || !page) return undefined;
		if (!a.tile) return { name: page.name, value: page.emoji };
		const entry = page.tiles.find((t) => t.id === a.tile);
		return entry ? { name: nameOf(entry), value: entry.emoji } : undefined;
	});
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="{id}-title" {onclose}>
	<header>
		<h2 id="{id}-title">Organise</h2>
		<button bind:this={done} type="button" class="done" onclick={close}>Done</button>
	</header>
	<p class="hint" id="{id}-hint">Drag a handle to move a page or a tile, or choose it for Move up and Move down<span class="keys"> (⌥↑ and ⌥↓ work too)</span>.</p>

	<ul
		class="pages"
		aria-label="Pages"
		aria-describedby="{id}-hint"
		use:sortable={{
			items: () => pages.map((p) => p.rkey),
			axis: 'y',
			handle: '.page-handle',
			onMove: (rkey, to) => onMovePage(rkey, to)
		}}
	>
		{#each pages as page, pi (page.rkey)}
			{@const rkey = page.rkey}
			{@const expanded = open.has(rkey)}
			<li
				class="page"
				data-sort-id={rkey}
				data-drop-page={rkey}
				class:drop-here={dropHere?.page === rkey && !dropHere.refused}
				class:drop-refused={dropHere?.page === rkey && dropHere.refused}
			>
				<!-- The row hears ⌥↑/⌥↓ from whichever of its controls has focus. -->
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<div class="row" role="group" aria-label={page.name} onkeydown={(e) => pageKeys(e, rkey, pi)}>
					<button
						type="button"
						class="handle page-handle"
						aria-label="Reorder {page.name}"
						aria-haspopup="menu"
						title="Drag to reorder, or choose to move up or down"
						onclick={(e) => (reordering = anchorAt(e.currentTarget, rkey, undefined, 120))}
					>
						<DotsSixVertical size={18} weight="bold" aria-hidden="true" />
					</button>
					<button
						bind:this={disclosures[rkey]}
						type="button"
						class="disclose"
						aria-expanded={expanded}
						aria-controls="{id}-tiles-{rkey}"
						onclick={() => toggle(rkey)}
					>
						<span class="caret" class:turned={expanded}><CaretRight size={14} weight="bold" aria-hidden="true" /></span>
						<span class="visually-hidden">Tiles on {page.name}, </span><span class="count">{page.tiles.length}</span>
					</button>
					<button
						bind:this={emojiButtons[rkey]}
						type="button"
						class="glyph"
						aria-label="Emoji for {page.name}"
						onclick={(e) => (picking = anchorAt(e.currentTarget, rkey))}
					>
						{#if page.emoji}<span aria-hidden="true">{page.emoji}</span>{:else}<span class="initial" aria-hidden="true">{initial(page.name)}</span>{/if}
					</button>
					<NameField value={page.name} label="Rename {page.name}" onCommit={(name) => onRenamePage(rkey, name)} />
					<button type="button" class="act danger" aria-label="Delete {page.name}" title="Delete page" onclick={() => deletePage(rkey)}>
						<Trash size={18} aria-hidden="true" />
					</button>
				</div>

				{#if dropHere?.page === rkey && dropHere.refused}
					<p class="drop-note" aria-hidden="true">Already there</p>
				{/if}

				{#if expanded}
					<ul
						class="tiles"
						id="{id}-tiles-{rkey}"
						aria-label="Tiles on {page.name}"
						use:sortable={{
							items: () => page.tiles.map((t) => t.id),
							axis: 'y',
							handle: '.tile-handle',
							onMove: (tile, to) => onMoveTile(rkey, tile, to),
							onDragOver: (tile, x, y) => dragOver(page, x, y, tile),
							onDrop: (tile, x, y) => drop(page, tile, x, y),
							onDragEnd: () => (dropHere = null)
						}}
					>
						{#each page.tiles as entry, ti (entry.id)}
							{@const tile = entry.id}
							{@const name = nameOf(entry)}
							{@const icon = iconOf(entry)}
							<li data-sort-id={tile} data-tile-row={tile}>
								<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
								<div class="row tile" role="group" aria-label={name} onkeydown={(e) => tileKeys(e, page, entry, ti)}>
									<button
										type="button"
										class="handle tile-handle"
										aria-label="Reorder {name}"
										aria-haspopup="menu"
										title="Drag to reorder or onto another page, or choose to move up or down"
										onclick={(e) => (reordering = anchorAt(e.currentTarget, rkey, tile, 120))}
									>
										<DotsSixVertical size={18} weight="bold" aria-hidden="true" />
									</button>
									<button
										bind:this={emojiButtons[tile]}
										type="button"
										class="glyph"
										aria-label="Emoji for {name}"
										onclick={(e) => (picking = anchorAt(e.currentTarget, rkey, tile))}
									>
										{#if entry.emoji}
											<span aria-hidden="true">{entry.emoji}</span>
										{:else if icon}
											<img src={icon} alt="" referrerpolicy="no-referrer" draggable="false" />
										{:else}
											<span class="none" aria-hidden="true">◆</span>
										{/if}
									</button>
									<NameField value={name} label="Rename {name}" onCommit={(label) => onRenameTile(rkey, tile, label)} />
									{#if pages.length > 1}
										<button
											type="button"
											class="act"
											aria-label="Move {name} to…"
											title="Move to another page"
											onclick={(e) => (moving = anchorAt(e.currentTarget, rkey, tile, 200))}
										>
											<ArrowBendUpRight size={18} aria-hidden="true" />
										</button>
									{/if}
									<button type="button" class="act danger" aria-label="Remove {name}" title="Remove from {page.name}" onclick={() => removeTile(rkey, tile)}>
										<X size={18} aria-hidden="true" />
									</button>
								</div>
							</li>
						{:else}
							<li class="empty">No tiles on this page yet.</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
	</ul>

	<Announcer scoped />

	<!-- Inside the dialog: anything outside a modal dialog sits beneath it. -->
	{#if reordering && reorderMenu}
		<ContextMenu items={reorderMenu.items} label={reorderMenu.label} x={reordering.x} y={reordering.y} onClose={closeReordering} />
	{/if}
	{#if moving?.tile}
		{@const anchor = moving}
		{@const tile = anchor.tile!}
		{@const from = pageOf(anchor.page)}
		{@const entry = from?.tiles.find((t) => t.id === tile)}
		{#if from && entry}
			<MovePageMenu
				name={nameOf(entry)}
				uri={entry.uri}
				from={from.rkey}
				{pages}
				x={anchor.x}
				y={anchor.y}
				onMove={moveHere(from.rkey, tile)}
				onClose={closeMoving}
			/>
		{/if}
	{/if}
</dialog>

{#if picking && pickingName}
	{@const anchor = picking}
	<EmojiPicker
		value={pickingName.value}
		target={pickingName.name}
		x={anchor.x}
		y={anchor.y}
		onPick={(emoji) => (anchor.tile ? onTileEmoji(anchor.page, anchor.tile, emoji) : onPageEmoji(anchor.page, emoji))}
		onClose={closePicker}
	/>
{/if}

<style>
	.sheet {
		display: flex;
		flex-direction: column;
		inset: 0 0 0 auto;
		width: min(520px, 100vw);
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0 0 0 auto;
		padding: 0 var(--safe-right) var(--safe-bottom) 0;
		border: 0;
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
		overflow: hidden;
		animation: sheet-in var(--dur-settle) var(--ease-settle);
	}
	.sheet:not([open]) {
		display: none;
	}
	.sheet::backdrop {
		background: var(--scrim);
	}
	@keyframes sheet-in {
		from {
			transform: translateX(32px);
			opacity: 0;
		}
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: calc(var(--safe-top) + var(--space-3)) var(--space-4) var(--space-2) var(--space-5);
	}
	h2 {
		margin: 0 auto 0 0;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 700;
		font-size: 1.6rem;
		letter-spacing: -0.01em;
	}
	.done {
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-control);
		background: var(--ink);
		color: var(--paper);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.hint {
		margin: 0;
		padding: 0 var(--space-5) var(--space-3);
		color: var(--muted);
		font-size: 0.85rem;
	}
	/* A touch screen has no ⌥ key to press. */
	@media (pointer: coarse) {
		.keys {
			display: none;
		}
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pages {
		flex: 1;
		overflow-y: auto;
		padding: 0 var(--space-3) var(--space-5);
	}
	.page {
		margin-bottom: var(--space-2);
		border: 1.5px solid transparent;
		border-radius: var(--radius-control);
		background: var(--surface);
	}
	.page.drop-here {
		border-color: var(--accent);
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	.page.drop-refused {
		border-color: var(--line);
		border-style: dashed;
	}
	.drop-note {
		margin: 0 0 var(--space-2) 64px;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 52px;
		padding: var(--space-1) var(--space-2) var(--space-1) var(--space-1);
	}
	.tiles {
		padding: 0 var(--space-2) var(--space-2) var(--space-6, 32px);
	}
	.tiles li {
		border-radius: 10px;
		background: var(--surface-raised);
		margin-top: var(--space-1);
	}
	.tiles .empty {
		padding: var(--space-2) var(--space-3);
		background: none;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.handle {
		display: grid;
		place-items: center;
		flex: none;
		/* Every control here is at least 44 px square (§12). */
		width: var(--target);
		height: var(--target);
		padding: 0;
		border: 0;
		border-radius: var(--radius-control);
		background: transparent;
		color: var(--muted);
		cursor: grab;
		touch-action: none;
	}
	.handle:hover {
		color: var(--ink);
	}
	.disclose {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		flex: none;
		min-width: 52px;
		height: var(--target);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.caret {
		display: inline-grid;
		transition: transform var(--dur-quick) var(--ease-settle);
	}
	.caret.turned {
		transform: rotate(90deg);
	}
	.glyph {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--target);
		height: var(--target);
		border: 1.5px solid var(--line);
		border-radius: 10px;
		background: var(--paper);
		font-size: 1.3rem;
		line-height: 1;
		cursor: pointer;
	}
	.glyph img {
		width: 24px;
		height: 24px;
		border-radius: 6px;
		object-fit: contain;
	}
	.initial {
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		font-size: 1.05rem;
	}
	.none {
		font-size: 0.7rem;
		color: var(--line);
	}
	.act {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--target);
		height: var(--target);
		border: 0;
		border-radius: 10px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.disclose:hover,
	.act:hover {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
		color: var(--ink);
	}
	.act.danger:hover {
		background: color-mix(in srgb, var(--danger) 12%, transparent);
		color: var(--danger);
	}
	li:global(.sort-source) {
		opacity: 0.35;
	}
	:global(.sort-ghost):has(> .row) {
		background: var(--surface-raised);
		border-radius: var(--radius-control);
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet {
			animation-duration: 1ms;
		}
	}
</style>
