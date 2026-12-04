<script lang="ts">
	import Plus from 'phosphor-svelte/lib/Plus';
	import { WheelStepper } from '#lib/tiles/gestures.js';
	import { graphemes } from '#lib/util/graphemes.js';
	import type { Page } from '#lib/gallery/model.js';

	interface Props {
		pages: Page[];
		current: string | undefined;
		editable: boolean;
		/** Horizontal bottom bar (compact) instead of the side rail. */
		horizontal: boolean;
		onSelect: (rkey: string) => void;
		onStep: (step: 1 | -1) => void;
		onAddPage?: () => void;
	}
	let { pages, current, editable, horizontal, onSelect, onStep, onAddPage }: Props = $props();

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

<nav class="rail" class:horizontal aria-label="Pages" {onwheel} data-testid={horizontal ? 'bottom-bar' : 'rail'}>
	<ul>
		{#each pages as page (page.rkey)}
			<li>
				<button
					type="button"
					class="page"
					aria-current={page.rkey === current ? 'page' : undefined}
					aria-label={page.name}
					title={page.name}
					onclick={() => onSelect(page.rkey)}
				>
					{#if page.emoji}
						<span class="emoji" aria-hidden="true">{page.emoji}</span>
					{:else}
						<span class="initial" aria-hidden="true">{initial(page.name)}</span>
					{/if}
				</button>
			</li>
		{/each}
		{#if editable && onAddPage}
			<li>
				<button type="button" class="page add" aria-label="New page" title="New page" onclick={onAddPage}>
					<Plus size={22} weight="bold" aria-hidden="true" />
				</button>
			</li>
		{/if}
	</ul>
</nav>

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
	.page {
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
