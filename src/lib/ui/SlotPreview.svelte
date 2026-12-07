<script lang="ts">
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
		onAction: (action: SlotAction) => void;
	}
	let { item, name, status, aspect, colour, onAction }: Props = $props();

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

<!-- The card (issue #5): its fill shows while the tile loads, around a tile smaller than the card and behind a
     transparent one; the screenshot, name and spinner give way to the tile once it is live. -->
<div class="card" class:live style:background={colour ?? 'var(--surface-raised)'} data-fill={colour ? 'colour' : hasShot ? 'blur' : 'surface'}>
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
		<div class="label">
			{#if iconUrl && !iconFailed}
				<img class="icon" src={iconUrl} alt="" decoding="async" referrerpolicy="no-referrer" draggable="false" onerror={() => (iconFailed = true)} />
			{:else}
				<span class="glyph" aria-hidden="true">{glyph}</span>
			{/if}
			<span class="name">{name}</span>
			{#if status.kind === 'loading'}
				<span class="loading" role="img" aria-label="Starting {name}"></span>
			{/if}
		</div>
	</div>
	{#if status.kind === 'error'}
		<SlotError error={status} {onAction} />
	{/if}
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
	.label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 100%;
		flex: none;
		background: color-mix(in srgb, var(--surface-raised) 86%, transparent);
		padding: var(--space-1) var(--space-3) var(--space-1) var(--space-1);
		border-radius: var(--radius-pill);
		color: var(--ink);
	}
	.icon,
	.glyph {
		width: 28px;
		height: 28px;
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
		font-size: 1.1rem;
		line-height: 1;
	}
	.name {
		min-width: 0;
		font-weight: 600;
		font-size: clamp(0.9rem, 1.4vw, 1.05rem);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.loading {
		width: 16px;
		height: 16px;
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
