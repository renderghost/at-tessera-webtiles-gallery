<script lang="ts">
	import type { StageController } from '#lib/tiles/stage-controller.svelte.js';

	let { controller }: { controller: StageController } = $props();

	const MAX_DOTS = 15;
	const count = $derived(controller.count);
	const current = $derived(controller.current);
	const label = $derived(current ? controller.nameOf(current) : count ? 'Add tiles' : '');

	let pointer: number | null = null;

	function onpointerdown(e: PointerEvent) {
		if (pointer !== null) return;
		pointer = e.pointerId;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		controller.dragStart(e.clientX, e.clientY, e.timeStamp);
	}
	function onpointermove(e: PointerEvent) {
		if (e.pointerId === pointer) controller.dragMove(e.clientX, e.clientY, e.timeStamp);
	}
	function onpointerup(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		pointer = null;
		controller.dragEnd(e.timeStamp);
	}
	function onpointercancel(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		pointer = null;
		controller.dragCancel();
	}
</script>

<!-- Pointer-only swipe zone: keyboard users move with ←/→ on the carousel. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="dots-bar" data-testid="dots-bar" {onpointerdown} {onpointermove} {onpointerup} {onpointercancel}>
	{#if count > 1 && count <= MAX_DOTS}
		<div class="dots" aria-hidden="true">
			{#each { length: count } as _, i (i)}
				<span class="dot" class:current={i === controller.index} class:plus={i >= controller.items.length}></span>
			{/each}
		</div>
	{:else if count > MAX_DOTS}
		<div class="count" aria-hidden="true">{controller.index + 1} / {count}</div>
	{/if}
	<div class="name" data-testid="dots-name">{label}</div>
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
	.name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
</style>
