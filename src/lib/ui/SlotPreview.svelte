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
		aspect: number;
		onAction: (action: SlotAction) => void;
	}
	let { item, name, status, aspect, onAction }: Props = $props();

	const preview = $derived(pickPreview(item.preview ?? { screenshots: [] }, aspect));
	const background = $derived(
		safeColour(item.preview?.backgroundColor) ?? safeColour(item.preview?.themeColor) ?? 'var(--surface-raised)'
	);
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
		width: 100%;
		height: 100%;
		object-fit: cover;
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
