<script lang="ts">
	import type { StageController, StageItem } from '#lib/tiles/stage-controller.svelte.js';

	interface Props {
		controller: StageController;
		pageName: string;
	}
	let { controller, pageName }: Props = $props();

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
		const last = items.length - 1;
		const to =
			e.key === 'ArrowRight' ? Math.min(i + 1, last) : e.key === 'ArrowLeft' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
		if (to < 0) return;
		e.preventDefault();
		select(to, true);
	}

	const icon = (item: StageItem) => item.preview?.iconUrl;
</script>

{#if items.length}
	<div class="tabs" role="tablist" aria-label="Tiles on {pageName}" bind:this={list} data-testid="tab-strip">
		{#each items as item, i (item.key)}
			{@const selected = i === controller.index}
			<button
				type="button"
				role="tab"
				class="tab"
				data-tab={i}
				aria-selected={selected}
				tabindex={selected || (controller.index >= items.length && i === 0) ? 0 : -1}
				onclick={() => select(i)}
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
			</button>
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
	.tab {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 220px;
		min-height: 40px;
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
