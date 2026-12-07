<script lang="ts">
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import type { CardWidth, TileView } from '#lib/gallery/schema.js';
	import { widthChoices } from '#lib/tiles/sizing.js';
	import { HEIGHTS, WIDTHS } from './card-look';

	/** The owner's part of a card's bar (issue #7): its width and height switches, and ⋯ for the tile menu. */
	interface Props {
		name: string;
		/** It declares a size: Full width or Snap, and a height to switch. Otherwise Full, Landscape or Portrait. */
		sized: boolean;
		width: CardWidth;
		view: TileView;
		/** The switches sit in the bar; otherwise (a phone, a narrow card) they're only in ⋯. */
		switches: boolean;
		onWidth: (width: CardWidth) => void;
		onView: (view: TileView) => void;
		onMenu: (opener: HTMLElement) => void;
	}
	let { name, sized, width, view, switches, onWidth, onView, onMenu }: Props = $props();

	let controls = $state<HTMLDivElement>();
	let more = $state<HTMLButtonElement>();
	// A choice can leave the card too narrow for its switches: the keyboard goes on to ⋯, not to the page.
	let refocus = false;
	$effect.pre(() => {
		void switches;
		const active = document.activeElement;
		refocus = !!controls && controls.contains(active) && active !== more;
	});
	$effect(() => {
		if (!switches && refocus && !controls?.contains(document.activeElement)) more?.focus();
		refocus = false;
	});
</script>

<div class="controls" bind:this={controls}>
	{#if switches}
		<div class="switch" role="group" aria-label="Card width">
			{#each widthChoices(sized) as w (w)}
				{@const choice = WIDTHS[w]}
				<button type="button" aria-label={choice.label} title={choice.label} aria-pressed={w === width} onclick={() => w !== width && onWidth(w)}>
					<choice.icon size={18} aria-hidden="true" />
				</button>
			{/each}
		</div>
		{#if sized}
			<div class="switch" role="group" aria-label="Height">
				{#each ['fill', 'actual'] as const as v (v)}
					{@const choice = HEIGHTS[v]}
					<button type="button" aria-label={choice.label} title={choice.label} aria-pressed={v === view} onclick={() => v !== view && onView(v)}>
						<choice.icon size={18} aria-hidden="true" />
					</button>
				{/each}
			</div>
		{/if}
	{/if}
	<button bind:this={more} type="button" class="more" aria-label="Options for {name}" aria-haspopup="menu" title="Options" onclick={(e) => onMenu(e.currentTarget)}>
		<DotsThree size={22} weight="bold" aria-hidden="true" />
	</button>
</div>

<style>
	/* Every button is a 44 px target (the bar's height); what you see of it is a 32 px pill inside. */
	.controls {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		flex: none;
		margin-left: auto;
	}
	.switch {
		position: relative;
		display: flex;
	}
	.switch::before {
		content: '';
		position: absolute;
		inset: 6px 0;
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--ink) 7%, transparent);
	}
	button {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--target);
		height: var(--target);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--ink);
		cursor: pointer;
	}
	button::before {
		content: '';
		position: absolute;
		inset: 6px;
		border-radius: var(--radius-pill);
	}
	button:hover::before {
		background: color-mix(in srgb, var(--ink) 10%, transparent);
	}
	button[aria-pressed='true'] {
		color: var(--paper);
	}
	button[aria-pressed='true']::before {
		background: var(--ink);
	}
	button :global(svg) {
		position: relative;
	}
</style>
