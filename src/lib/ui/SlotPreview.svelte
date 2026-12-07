<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CARD_BAR } from '#lib/tiles/geometry.js';
	import { graphemes } from '#lib/util/graphemes.js';
	import { pickPreview } from '#lib/tiles/preview.js';
	import type { SlotAction, SlotState } from '#lib/tiles/runtime.js';
	import type { StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import SlotError from './SlotError.svelte';

	interface Props {
		item: StageItem;
		name: string;
		status: SlotState;
		/** The tile's own shape, for picking a screenshot. */
		aspect: number;
		/** The card's fill: the tile's declared colour, already checked. Without one, its screenshot, blurred. */
		colour?: string;
		/** The card in front of you: only its bar takes input. Others' are inert, so a press goes to the card. */
		current: boolean;
		/** The owner's switches and ⋯, at the end of the bar. */
		controls?: Snippet;
		onAction: (action: SlotAction) => void;
	}
	let { item, name, status, aspect, colour, current, controls, onAction }: Props = $props();

	const shot = $derived(pickPreview({ screenshots: item.preview?.screenshots ?? [] }, aspect));
	const iconUrl = $derived(item.preview?.iconUrl);
	const glyph = $derived(item.emoji ?? (graphemes(name.trim())[0] ?? '◇').toLocaleUpperCase());
	const live = $derived(status.kind === 'live');
	let shotFailed = $state(false);
	let iconFailed = $state(false);
	$effect(() => {
		void shot;
		shotFailed = false;
	});
	$effect(() => {
		void iconUrl;
		iconFailed = false;
	});
	const hasShot = $derived(shot.kind === 'screenshot' && !shotFailed);
</script>

<!-- The card (issues #5, #7): a bar along the top with the tile's icon and name; beneath it the card's fill,
     which shows while the tile loads, around a tile smaller than the card and behind a transparent one. The
     screenshot and spinner give way to the tile once it is live. -->
<div class="card" class:live style:background={colour ?? 'var(--surface-raised)'} data-fill={colour ? 'colour' : hasShot ? 'blur' : 'surface'}>
	<div class="bar" style:height="{CARD_BAR}px" inert={!current} data-testid="card-bar">
		{#if iconUrl && !iconFailed}
			<img class="icon" src={iconUrl} alt="" decoding="async" referrerpolicy="no-referrer" draggable="false" onerror={() => (iconFailed = true)} />
		{:else}
			<span class="glyph" aria-hidden="true">{glyph}</span>
		{/if}
		<span class="name">{name}</span>
		{@render controls?.()}
	</div>
	<div class="body" style:top="{CARD_BAR}px">
		{#if !colour && hasShot && shot.kind === 'screenshot'}
			<img class="backdrop" src={shot.url} alt="" decoding="async" referrerpolicy="no-referrer" draggable="false" />
		{/if}
		<div class="content" aria-hidden={live ? 'true' : undefined}>
			{#if hasShot && shot.kind === 'screenshot'}
				<img
					class="shot"
					src={shot.url}
					alt=""
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					draggable="false"
					onerror={() => (shotFailed = true)}
				/>
			{/if}
			{#if status.kind === 'loading'}
				<span class="loading" role="img" aria-label="Starting {name}"></span>
			{/if}
		</div>
		{#if status.kind === 'error'}
			<SlotError error={status} {onAction} />
		{/if}
	</div>
</div>

<style>
	.card {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: var(--radius-card);
		box-shadow: var(--shadow);
		outline: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
		outline-offset: -1px;
	}
	.bar {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 0 var(--space-1) 0 var(--space-3);
		background: var(--surface-raised);
		border-bottom: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
		color: var(--ink);
	}
	.body {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.backdrop {
		position: absolute;
		inset: -12%;
		width: 124%;
		height: 124%;
		object-fit: cover;
		filter: blur(36px) saturate(1.2);
		opacity: 0.9;
		user-select: none;
		pointer-events: none;
	}
	.content {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		padding: var(--space-5) var(--space-4);
		transition: opacity 200ms ease;
	}
	.live .content {
		opacity: 0;
	}
	.shot {
		/* At its own shape, whole, centred: the tile lays itself out afresh when it starts. */
		display: block;
		min-height: 0;
		max-width: 100%;
		max-height: 100%;
		flex: 0 1 auto;
		object-fit: contain;
		border-radius: calc(var(--radius-card) * 0.6);
		box-shadow: var(--shadow);
		user-select: none;
	}
	.icon,
	.glyph {
		width: 24px;
		height: 24px;
		flex: none;
		border-radius: 22%;
	}
	.icon {
		object-fit: contain;
	}
	.glyph {
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		font-size: 1rem;
		line-height: 1;
	}
	.name {
		flex: 1 1 auto;
		min-width: 0;
		font-weight: 600;
		font-size: 0.95rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.loading {
		width: 20px;
		height: 20px;
		flex: none;
		border-radius: 50%;
		border: 2.5px solid color-mix(in srgb, var(--ink) 18%, transparent);
		border-top-color: var(--accent);
		animation: spin 0.9s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.loading {
			animation-duration: 3s;
		}
		.content {
			transition-duration: 0ms;
		}
	}
</style>
