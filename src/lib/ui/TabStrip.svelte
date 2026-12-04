<script lang="ts">
	import { tick } from 'svelte';
	import DotsSixVertical from 'phosphor-svelte/lib/DotsSixVertical';
	import X from 'phosphor-svelte/lib/X';
	import type { StageController, StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import InlineEdit from './InlineEdit.svelte';
	import NameField from './NameField.svelte';
	import { sortable } from './sortable.js';

	interface Props {
		controller: StageController;
		pageName: string;
		/** Tabs can be dragged, renamed and given a menu. */
		editable?: boolean;
		/** The tile whose name is being edited in its tab. */
		renaming?: string | null;
		onMove?: (key: string, toIndex: number) => void;
		/** Opens the tile's menu at x, y; `opener` gets the keyboard back when it closes. */
		onMenu?: (key: string, x: number, y: number, opener: HTMLElement) => void;
		/** A new name, or undefined when the edit was cancelled. */
		onRenamed?: (key: string, name: string | undefined) => void;
		/** Edit mode (§5.4): every tab shows a handle, its name as a field, and a remove button. */
		editing?: boolean;
		onRemove?: (key: string) => void;
	}
	let {
		controller,
		pageName,
		editable = false,
		renaming = $bindable(null),
		onMove,
		onMenu,
		onRenamed,
		editing = false,
		onRemove
	}: Props = $props();
	const uid = $props.id();

	let list = $state<HTMLElement>();
	const items = $derived(controller.items);

	// Keep the current tab in view.
	$effect(() => {
		const i = controller.index;
		list?.querySelector<HTMLElement>(`[data-tab="${i}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	function select(i: number, focus = false) {
		controller.goTo(i);
		if (focus) queueMicrotask(() => list?.querySelector<HTMLElement>(`[data-tab="${i}"]`)?.focus());
	}

	function onkeydown(e: KeyboardEvent, i: number) {
		// ⌥ and an arrow moves the tile itself: the stage's to answer.
		if (e.altKey || e.ctrlKey || e.metaKey) return;
		const last = items.length - 1;
		const to =
			e.key === 'ArrowRight' ? Math.min(i + 1, last) : e.key === 'ArrowLeft' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
		if (to < 0) return;
		e.preventDefault();
		select(to, true);
	}

	const icon = (item: StageItem) => item.preview?.iconUrl;
	const tabFor = (key: string) => list?.querySelector<HTMLElement>(`[data-sort-id="${CSS.escape(key)}"]`) ?? null;

	function oncontextmenu(e: MouseEvent, key: string) {
		if (!editable || !onMenu) return;
		e.preventDefault();
		// A held finger is the sortable's: it opens the menu on release, unless the tab was dragged.
		if ((e as PointerEvent).pointerType === 'touch') return;
		const el = e.currentTarget as HTMLElement;
		// From the keyboard (Shift+F10, the menu key) there is no pointer: open under the tab.
		if (e.clientX === 0 && e.clientY === 0) {
			const r = el.getBoundingClientRect();
			onMenu(key, r.left, r.bottom + 4, el);
		} else onMenu(key, e.clientX, e.clientY, el);
	}

	async function endRename(key: string, byKey: boolean, name?: string) {
		onRenamed?.(key, name);
		if (!byKey) return;
		await tick();
		tabFor(key)?.focus();
	}
</script>

{#if items.length && editing}
	<!-- Edit mode: a list, not tabs: each row holds its own controls. Focusing a row's name still shows its tile. -->
	<ul
		class="tabs editing"
		aria-label="Tiles on {pageName}"
		bind:this={list}
		data-testid="tab-strip"
		use:sortable={{
			items: () => items.map((it) => it.key),
			axis: 'x',
			handle: '.handle',
			enabled: !!onMove,
			onMove: (key, to) => onMove?.(key, to)
		}}
	>
		{#each items as item, i (item.key)}
			{@const name = controller.nameOf(item)}
			{@const key = item.key}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<li
				class="tab edit"
				data-tab={i}
				data-sort-id={key}
				aria-current={i === controller.index ? 'true' : undefined}
				onclick={(e) => {
					if (!(e.target instanceof Element && e.target.closest('input, button'))) select(i);
				}}
			>
				<span class="handle" aria-hidden="true" title="Drag to reorder"><DotsSixVertical size={16} weight="bold" /></span>
				{#if item.emoji}
					<span class="emoji" aria-hidden="true">{item.emoji}</span>
				{:else if icon(item)}
					<img class="icon" src={icon(item)} alt="" referrerpolicy="no-referrer" draggable="false" />
				{/if}
				<NameField value={name} label="Rename {name}" onCommit={(next) => onRenamed?.(key, next)} onfocus={() => select(i)} />
				{#if onRemove}
					<button type="button" class="remove" aria-label="Remove {name}" title="Remove from {pageName}" onclick={() => onRemove(key)}>
						<X size={14} weight="bold" aria-hidden="true" />
					</button>
				{/if}
			</li>
		{/each}
	</ul>
{:else if items.length}
	<!-- Said after an updated tile's name, which stays as it is for voice control. -->
	<span id="{uid}-updated" hidden>Updated</span>
	<div
		class="tabs"
		role="tablist"
		aria-label="Tiles on {pageName}"
		bind:this={list}
		data-testid="tab-strip"
		use:sortable={{
			items: () => items.map((it) => it.key),
			axis: 'x',
			enabled: editable && !!onMove,
			onMove: (key, to) => onMove?.(key, to),
			onHold: (key, x, y) => {
				const el = tabFor(key);
				if (el) onMenu?.(key, x, y, el);
			}
		}}
	>
		{#each items as item, i (item.key)}
			{@const selected = i === controller.index}
			{#if renaming === item.key}
				{@const key = item.key}
				<div class="rename">
					<InlineEdit value={controller.nameOf(item)} label="Tile name" onCommit={(name, byKey) => endRename(key, byKey, name)} onCancel={(byKey) => endRename(key, byKey)} />
				</div>
			{:else}
			<button
				type="button"
				role="tab"
				class="tab"
				data-tab={i}
				data-sort-id={item.key}
				aria-selected={selected}
				aria-describedby={controller.isUpdated(item) ? `${uid}-updated` : undefined}
				aria-haspopup={editable && onMenu ? 'menu' : undefined}
				tabindex={selected || (controller.index >= items.length && i === 0) ? 0 : -1}
				onclick={() => select(i)}
				ondblclick={() => editable && onRenamed && onMenu && (renaming = item.key)}
				oncontextmenu={(e) => oncontextmenu(e, item.key)}
				onkeydown={(e) => onkeydown(e, i)}
			>
				{#if item.emoji}
					<span class="emoji" aria-hidden="true">{item.emoji}</span>
				{:else if icon(item)}
					<img class="icon" src={icon(item)} alt="" referrerpolicy="no-referrer" draggable="false" />
				{:else}
					<span class="glyph" aria-hidden="true">◆</span>
				{/if}
				<span class="name">{controller.nameOf(item)}</span>
				{#if controller.isUpdated(item)}<span class="updated" data-testid="updated-dot" aria-hidden="true"></span>{/if}
			</button>
			{/if}
		{/each}
	</div>
{/if}

<style>
	.tabs {
		display: flex;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		overflow-x: auto;
		scrollbar-width: none;
		mask-image: linear-gradient(to right, transparent, #000 12px, #000 calc(100% - 12px), transparent);
	}
	.updated {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0 2px var(--surface);
	}
	.tab {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 220px;
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid transparent;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-weight: 600;
		font-size: 0.92rem;
		cursor: pointer;
		transition:
			background var(--dur-quick),
			color var(--dur-quick);
	}
	.rename {
		flex: none;
		width: 220px;
	}
	.editing {
		margin: 0;
		list-style: none;
		align-items: center;
	}
	.tab.edit {
		gap: var(--space-1);
		width: 236px;
		max-width: none;
		padding: 0 var(--space-1);
		border-color: var(--line);
		color: var(--ink);
		cursor: default;
	}
	.tab.edit[aria-current='true'] {
		background: var(--surface-raised);
		border-color: var(--accent);
	}
	.handle {
		display: grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 32px;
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
		margin-inline-end: calc(-1 * var(--space-2));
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
	.tab:global(.sort-source) {
		opacity: 0.35;
	}
	.tab:global(.sort-lifted) {
		background: var(--surface-raised);
		box-shadow: var(--shadow-lift);
	}
	:global(.tab.sort-ghost) {
		background: var(--surface-raised);
		color: var(--ink);
		border-color: var(--line);
		cursor: grabbing;
	}
	.tab:hover {
		background: var(--surface);
		color: var(--ink);
	}
	.tab[aria-selected='true'] {
		background: var(--surface-raised);
		border-color: var(--line);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.emoji {
		font-size: 1.05rem;
	}
	.icon {
		width: 20px;
		height: 20px;
		border-radius: 5px;
		object-fit: contain;
	}
	.glyph {
		font-size: 0.7rem;
		color: var(--line);
	}
</style>
