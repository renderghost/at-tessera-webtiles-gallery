<script lang="ts">
	import { tick } from 'svelte';
	import ArrowDown from 'phosphor-svelte/lib/ArrowDown';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import DotsSixVertical from 'phosphor-svelte/lib/DotsSixVertical';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Plus from 'phosphor-svelte/lib/Plus';
	import Smiley from 'phosphor-svelte/lib/Smiley';
	import Trash from 'phosphor-svelte/lib/Trash';
	import X from 'phosphor-svelte/lib/X';
	import { WheelStepper } from '#lib/tiles/gestures.js';
	import { graphemes } from '#lib/util/graphemes.js';
	import type { Page } from '#lib/gallery/model.js';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import InlineEdit from './InlineEdit.svelte';
	import NameField from './NameField.svelte';
	import { sortable } from './sortable.js';

	interface Props {
		pages: Page[];
		current: string | undefined;
		editable: boolean;
		/** Horizontal bottom bar (compact) instead of the side rail. */
		horizontal: boolean;
		onSelect: (rkey: string) => void;
		onStep: (step: 1 | -1) => void;
		onAddPage?: () => void;
		onRename?: (rkey: string, name: string) => void;
		onDelete?: (rkey: string) => void;
		onEmoji?: (rkey: string, emoji: string | undefined) => void;
		/** Drag to reorder: the page lands at `toIndex`. */
		onMovePage?: (rkey: string, toIndex: number) => void;
		/** The page whose name is being edited inline (the shell sets it after adding a page). */
		renaming?: string | null;
		/** Edit mode (§5.4): each page shows a handle, its name as a field and a delete button. Side rail only. */
		editing?: boolean;
	}
	let {
		pages,
		current,
		editable,
		horizontal,
		onSelect,
		onStep,
		onAddPage,
		onRename,
		onDelete,
		onEmoji,
		onMovePage,
		renaming = $bindable(null),
		editing = false
	}: Props = $props();

	const buttons: Record<string, HTMLButtonElement> = {};
	let menu = $state<{ rkey: string; x: number; y: number } | null>(null);
	const sorting = $derived(editable && !!onRename);

	const menuPage = $derived(menu ? pages.find((p) => p.rkey === menu!.rkey) : undefined);
	const menuItems = $derived.by<MenuItem[]>(() => {
		// Captured now: the menu closes (and menuPage clears) before an item's action runs.
		const rkey = menuPage?.rkey;
		if (!rkey) return [];
		// Moves without dragging (WCAG 2.5.7), named for the way the pages run.
		const move = onMovePage;
		const at = pages.findIndex((p) => p.rkey === rkey);
		const last = pages.length - 1;
		const moves: MenuItem[] =
			move && last > 0
				? [
						{ label: horizontal ? 'Move left' : 'Move up', icon: horizontal ? ArrowLeft : ArrowUp, disabled: at === 0, note: at === 0 ? 'Already first' : undefined, action: () => void moveKeepingFocus(rkey, () => move(rkey, at - 1)) },
						{ label: horizontal ? 'Move right' : 'Move down', icon: horizontal ? ArrowRight : ArrowDown, disabled: at === last, note: at === last ? 'Already last' : undefined, action: () => void moveKeepingFocus(rkey, () => move(rkey, at + 1)) }
					]
				: [];
		return [
			{ label: 'Rename', icon: PencilSimple, action: () => startRename(rkey) },
			...(onEmoji ? [{ label: 'Emoji', icon: Smiley, action: () => startEmoji(rkey) }] : []),
			...moves,
			...(onDelete ? [{ label: 'Delete page', icon: Trash, danger: true, action: () => onDelete(rkey) }] : [])
		];
	});

	/** Where the inline name field sits: beside the rail item, or above the bottom-bar item. */
	let editAt = $state<{ left: number; top?: number; bottom?: number } | null>(null);

	/** A moved page's button is re-inserted, which drops focus: it goes back. */
	async function moveKeepingFocus(rkey: string, run: () => void) {
		run();
		await tick();
		buttons[rkey]?.focus();
	}

	function startRename(rkey: string) {
		if (!editable || !onRename) return;
		renaming = rkey;
	}

	$effect(() => {
		const rkey = renaming;
		if (!rkey) {
			editAt = null;
			return;
		}
		const rect = buttons[rkey]?.getBoundingClientRect();
		if (!rect) return;
		const width = 220;
		editAt = horizontal
			? { left: Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 8)), bottom: innerHeight - rect.top + 8 }
			: { left: rect.right + 8, top: rect.top + rect.height / 2 - 20 };
	});

	let picking = $state<{ rkey: string; x: number; y: number } | null>(null);
	const pickingPage = $derived(picking ? pages.find((p) => p.rkey === picking!.rkey) : undefined);

	function startEmoji(rkey: string) {
		const rect = buttons[rkey]?.getBoundingClientRect();
		if (!rect) return;
		picking = horizontal ? { rkey, x: rect.left, y: rect.top - 428 } : { rkey, x: rect.right + 8, y: rect.top };
	}

	function endEmoji(rkey: string) {
		picking = null;
		buttons[rkey]?.focus();
	}

	function endRename(rkey: string, byKey: boolean, name?: string) {
		renaming = null;
		if (name !== undefined) onRename?.(rkey, name);
		if (byKey) buttons[rkey]?.focus();
	}

	function openMenu(rkey: string, x: number, y: number) {
		if (!editable || !onRename) return;
		menu = { rkey, x, y };
	}

	function oncontextmenu(e: MouseEvent, rkey: string) {
		if (!editable || !onRename) return;
		e.preventDefault();
		// A held finger lifts the page to drag it; letting go opens the menu (sortable's onHold).
		if ((e as PointerEvent).pointerType === 'touch') return;
		if (menu?.rkey === rkey) return;
		// From the keyboard (Shift+F10, the menu key) the event has no pointer position: open by the item.
		if (e.clientX === 0 && e.clientY === 0) {
			const rect = buttons[rkey].getBoundingClientRect();
			openMenu(rkey, horizontal ? rect.left : rect.right + 4, horizontal ? rect.top - 4 : rect.top);
		} else {
			openMenu(rkey, e.clientX, e.clientY);
		}
	}

	function closeMenu(restoreFocus: boolean) {
		const rkey = menu?.rkey;
		menu = null;
		if (restoreFocus && rkey) buttons[rkey]?.focus();
	}

	const stepper = new WheelStepper();
	const initial = (name: string) => (graphemes(name.trim())[0] ?? '·').toLocaleUpperCase();

	function onwheel(e: WheelEvent) {
		if (horizontal) return;
		if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
		e.preventDefault();
		const step = stepper.push(e.deltaY, e.deltaX, e.timeStamp);
		if (step) onStep(step);
	}
</script>

<nav class="rail" class:horizontal class:editing aria-label="Pages" {onwheel} data-testid={horizontal ? 'bottom-bar' : 'rail'}>
	<ul
		use:sortable={{
			items: () => pages.map((p) => p.rkey),
			axis: horizontal ? 'x' : 'y',
			enabled: sorting,
			handle: editing ? '.handle' : undefined,
			onMove: (rkey, to) => onMovePage?.(rkey, to),
			onHold: (rkey, x, y) => openMenu(rkey, x, y)
		}}
	>
		{#each pages as page (page.rkey)}
			<li data-sort-id={page.rkey} class:edit-row={editing}>
				{#if editing}
					<span class="handle" aria-hidden="true" title="Drag to reorder"><DotsSixVertical size={16} weight="bold" /></span>
				{/if}
				<button
					bind:this={buttons[page.rkey]}
					type="button"
					class="page"
					aria-current={page.rkey === current ? 'page' : undefined}
					aria-label={page.name}
					aria-haspopup={editable && onRename ? 'menu' : undefined}
					title={page.name}
					onclick={() => onSelect(page.rkey)}
					ondblclick={() => startRename(page.rkey)}
					oncontextmenu={(e) => oncontextmenu(e, page.rkey)}
				>
					{#if page.emoji}
						<span class="emoji" aria-hidden="true">{page.emoji}</span>
					{:else}
						<span class="initial" aria-hidden="true">{initial(page.name)}</span>
					{/if}
				</button>
				{#if editing}
					{@const rkey = page.rkey}
					<NameField value={page.name} label="Rename {page.name}" onCommit={(name) => onRename?.(rkey, name)} />
					{#if onDelete}
						<button type="button" class="remove" aria-label="Delete {page.name}" title="Delete page" onclick={() => onDelete(rkey)}>
							<X size={14} weight="bold" aria-hidden="true" />
						</button>
					{/if}
				{/if}
			</li>
		{/each}
		{#if renaming && editAt}
			{@const page = pages.find((p) => p.rkey === renaming)}
			{#if page}
				{@const rkey = page.rkey}
				<li class="rename" style:left="{editAt.left}px" style:top={editAt.top !== undefined ? `${editAt.top}px` : undefined} style:bottom={editAt.bottom !== undefined ? `${editAt.bottom}px` : undefined}>
					{#key rkey}
						<InlineEdit value={page.name} label="Page name" onCommit={(name, byKey) => endRename(rkey, byKey, name)} onCancel={(byKey) => endRename(rkey, byKey)} />
					{/key}
				</li>
			{/if}
		{/if}
		{#if editable && onAddPage}
			<li>
				<button type="button" class="page add" aria-label="New page" title="New page" onclick={onAddPage}>
					<Plus size={22} weight="bold" aria-hidden="true" />
				</button>
			</li>
		{/if}
	</ul>
</nav>

{#if menu && menuPage}
	<ContextMenu items={menuItems} label="{menuPage.name} page" x={menu.x} y={menu.y} onClose={closeMenu} />
{/if}

{#if picking && pickingPage}
	{@const rkey = pickingPage.rkey}
	<EmojiPicker
		value={pickingPage.emoji}
		target={pickingPage.name}
		x={picking.x}
		y={picking.y}
		onPick={(emoji) => onEmoji?.(rkey, emoji)}
		onClose={() => endEmoji(rkey)}
	/>
{/if}

<style>
	.rail {
		display: flex;
		flex-direction: column;
		padding: var(--space-3) var(--space-2);
		overflow-y: auto;
		scrollbar-width: none;
	}
	ul {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.horizontal {
		flex-direction: row;
		padding: var(--space-2) var(--space-3) calc(var(--space-2) + var(--safe-bottom));
		overflow-x: auto;
		overflow-y: hidden;
		border-top: 1px solid var(--line);
		background: var(--paper);
	}
	.horizontal ul {
		flex-direction: row;
		margin: 0 auto;
	}
	.editing {
		width: 272px;
	}
	.editing ul {
		align-items: stretch;
	}
	.edit-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.edit-row .page {
		flex: none;
	}
	.handle {
		display: grid;
		place-items: center;
		flex: none;
		width: 20px;
		height: 40px;
		color: var(--muted);
		cursor: grab;
		touch-action: none;
	}
	.remove {
		display: grid;
		place-items: center;
		flex: none;
		/* 44 px to touch (§12), though the badge reads small. */
		width: var(--target);
		height: var(--target);

		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.remove:hover {
		background: color-mix(in srgb, var(--danger) 12%, transparent);
		color: var(--danger);
	}
	.rename {
		position: fixed;
		z-index: 40;
		width: 220px;
	}
	.page {
		-webkit-touch-callout: none;
		user-select: none;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border: 1.5px solid transparent;
		border-radius: 14px;
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
		transition:
			background var(--dur-quick),
			border-color var(--dur-quick),
			transform var(--dur-quick);
	}
	.page:hover {
		background: var(--surface-raised);
		border-color: var(--line);
	}
	.page[aria-current='page'] {
		background: var(--surface-raised);
		border-color: var(--accent);
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	.emoji {
		font-size: 1.5rem;
		line-height: 1;
	}
	.initial {
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		font-size: 1.25rem;
	}
	li:global(.sort-source) .page {
		opacity: 0.35;
	}
	li:global(.sort-lifted) .page {
		transform: scale(1.08);
		border-color: var(--accent);
	}
	:global(.sort-ghost) .page {
		background: var(--surface-raised);
		border-color: var(--accent);
	}
	.add {
		background: transparent;
		border: 1.5px dashed var(--line);
		color: var(--muted);
	}
	.add:hover {
		color: var(--accent);
		border-color: var(--accent);
	}
</style>
