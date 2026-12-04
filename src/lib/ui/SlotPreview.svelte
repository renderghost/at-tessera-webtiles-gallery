<script lang="ts">
	import { graphemes } from '#lib/util/graphemes.js';
	import { pickPreview, safeColour } from '#lib/tiles/preview.js';
	import type { SlotAction, SlotState } from '#lib/tiles/runtime.js';
	import type { StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import SlotError from './SlotError.svelte';

	interface Props {
		item: StageItem;
		name: string;
		status: SlotState;
		/** The tile's own shape, for picking a screenshot. */
		aspect: number;
		/** How much of the card's height the running tile covers: a screenshot is drawn that tall, centred. */
		fill?: number;
		/** The bands' colour (§6.1), already checked; also the card's colour when there is no screenshot. */
		background?: string;
		onAction: (action: SlotAction) => void;
	}
	let { item, name, status, aspect, fill = 1, background: bands, onAction }: Props = $props();

	const preview = $derived(pickPreview(item.preview ?? { screenshots: [] }, aspect));
	const background = $derived(
		bands ?? safeColour(item.preview?.backgroundColor) ?? safeColour(item.preview?.themeColor) ?? 'var(--surface-raised)'
	);
	const shotFill = $derived(Number.isFinite(fill) && fill > 0 ? Math.min(fill, 1) : 1);
	const glyph = $derived(item.emoji ?? (graphemes(name.trim())[0] ?? '◇').toLocaleUpperCase());
	let failed = $state(false);
	$effect(() => {
		void preview;
		failed = false;
	});
</script>

<div class="card" style:background>
	{#if preview.kind === 'screenshot' && !failed}
		<img
			class="shot"
			style:top="{(1 - shotFill) * 50}%"
			style:height="{shotFill * 100}%"
			src={preview.url}
			alt=""
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			draggable="false"
			onerror={() => (failed = true)}
		/>
	{:else}
		<div class="face">
			{#if preview.kind === 'icon' && !failed}
				<img
					class="icon"
					src={preview.url}
					alt=""
					decoding="async"
					referrerpolicy="no-referrer"
					draggable="false"
					onerror={() => (failed = true)}
				/>
			{:else}
				<span class="glyph" aria-hidden="true">{glyph}</span>
			{/if}
			<span class="name">{name}</span>
		</div>
	{/if}
	{#if status.kind === 'loading'}
		<span class="loading" role="img" aria-label="Starting {name}"></span>
	{:else if status.kind === 'error'}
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
	.shot {
		position: absolute;
		left: 0;
		width: 100%;
		object-fit: cover;
		/* A tall tile shows its top first, as the running tile does. */
		object-position: center top;
		display: block;
		user-select: none;
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-4);
		text-align: center;
	}
	.icon {
		width: clamp(48px, 22%, 128px);
		aspect-ratio: 1;
		object-fit: contain;
		border-radius: 22%;
	}
	.glyph {
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		font-size: clamp(2.5rem, 8vw, 5rem);
		line-height: 1;
	}
	.name {
		max-width: 24ch;
		font-weight: 600;
		font-size: clamp(0.95rem, 1.6vw, 1.2rem);
		overflow-wrap: anywhere;
		background: color-mix(in srgb, var(--surface-raised) 82%, transparent);
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius-pill);
		color: var(--ink);
	}
	.loading {
		position: absolute;
		right: var(--space-3);
		bottom: var(--space-3);
		width: 18px;
		height: 18px;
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
	}
</style>
