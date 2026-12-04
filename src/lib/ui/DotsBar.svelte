<script lang="ts">
	import type { StageController } from '#lib/tiles/stage-controller.svelte.js';
	import { LongPress } from '#lib/util/long-press.js';
	import InlineEdit from './InlineEdit.svelte';

	interface Props {
		controller: StageController;
		/** Holding the bar (or right-clicking it) opens the current tile's menu. */
		editable?: boolean;
		/** The tile whose name is being edited here. */
		renaming?: string | null;
		onMenu?: (key: string, x: number, y: number, opener: HTMLElement) => void;
		onRenamed?: (key: string, name: string | undefined) => void;
	}
	let { controller, editable = false, renaming = null, onMenu, onRenamed }: Props = $props();

	let nameEl = $state<HTMLElement>();
	// A finger held still on the bar is asking for the tile's menu, not swiping.
	const hold = new LongPress((x, y) => {
		const key = controller.current?.key;
		if (!key || !editable || !onMenu) return;
		pointer = null;
		controller.dragCancel();
		if (nameEl) onMenu(key, x, y, nameEl);
	});

	const MAX_DOTS = 15;
	const count = $derived(controller.count);
	const current = $derived(controller.current);
	const label = $derived(current ? controller.nameOf(current) : count ? 'Add tiles' : '');

	let pointer: number | null = null;

	function onpointerdown(e: PointerEvent) {
		if (pointer !== null) return;
		if (e.target instanceof Element && e.target.closest('input')) return;
		pointer = e.pointerId;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		controller.dragStart(e.clientX, e.clientY, e.timeStamp);
		if (editable && controller.current) hold.down(e);
	}
	function onpointermove(e: PointerEvent) {
		hold.move(e);
		if (e.pointerId === pointer) controller.dragMove(e.clientX, e.clientY, e.timeStamp);
	}
	function onpointerup(e: PointerEvent) {
		hold.up();
		if (e.pointerId !== pointer) return;
		pointer = null;
		controller.dragEnd(e.timeStamp);
	}
	function onpointercancel(e: PointerEvent) {
		hold.cancel();
		if (e.pointerId !== pointer) return;
		pointer = null;
		controller.dragCancel();
	}
	function oncontextmenu(e: MouseEvent) {
		const key = controller.current?.key;
		if (!key || !editable || !onMenu) return;
		e.preventDefault();
		// A held finger is the long-press's to answer.
		if ((e as PointerEvent).pointerType === 'touch' || !nameEl) return;
		onMenu(key, e.clientX, e.clientY, nameEl);
	}
</script>

<!-- Pointer-only swipe zone: keyboard users move with ←/→ on the carousel. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="dots-bar" data-testid="dots-bar" {onpointerdown} {onpointermove} {onpointerup} {onpointercancel} {oncontextmenu}>
	{#if count > 1 && count <= MAX_DOTS}
		<div class="dots" aria-hidden="true">
			{#each { length: count } as _, i (i)}
				{@const item = controller.items[i]}
				<span class="dot" class:current={i === controller.index} class:plus={!item} class:updated={!!item && controller.isUpdated(item)}></span>
			{/each}
		</div>
	{:else if count > MAX_DOTS}
		<div class="count" aria-hidden="true">{controller.index + 1} / {count}</div>
	{/if}
	{#if current && renaming === current.key}
		{@const key = current.key}
		<div class="rename">
			<InlineEdit value={controller.nameOf(current)} label="Tile name" onCommit={(name) => onRenamed?.(key, name)} onCancel={() => onRenamed?.(key, undefined)} />
		</div>
	{:else}
		<div class="name" data-testid="dots-name" bind:this={nameEl}>
			{label}{#if current && controller.isUpdated(current)}<span class="visually-hidden">, updated</span><span class="updated" data-testid="updated-dot" aria-hidden="true"></span>{/if}
		</div>
	{/if}
</div>

<style>
	.dots-bar {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: var(--space-1);
		min-height: 56px;
		padding: var(--space-1) var(--space-4);
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.dots {
		display: flex;
		gap: 6px;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: var(--radius-pill);
		background: var(--line);
		transition:
			width var(--dur-settle) var(--ease-settle),
			background var(--dur-quick);
	}
	.dot.current {
		width: 20px;
		background: var(--ink);
	}
	.dot.updated {
		background: var(--accent);
	}
	.updated {
		display: inline-block;
		width: 7px;
		height: 7px;
		margin-inline-start: var(--space-2);
		border-radius: 50%;
		background: var(--accent);
		vertical-align: middle;
	}
	.dot.plus {
		background: transparent;
		box-shadow: inset 0 0 0 1.5px var(--line);
	}
	.dot.plus.current {
		background: var(--accent);
		box-shadow: none;
	}
	.count {
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--muted);
	}
	.rename {
		width: min(320px, 100%);
	}
	.name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
</style>
