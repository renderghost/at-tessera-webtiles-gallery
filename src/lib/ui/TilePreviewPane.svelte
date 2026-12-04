<script lang="ts">
	import { onMount } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import Announcer from './Announcer.svelte';
	import type { Tile } from '@dasl/tile-loader';
	import { tileLinks } from '@dasl/tile-loader/link';
	import { askBeforeOpening } from '#lib/tiles/link-prompt.js';
	import { tileSize } from '@dasl/tile-loader/size';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import type { Size } from '#lib/tiles/geometry.js';
	import {
		browserSupported,
		forgetTile,
		loadTileRecord,
		stateForLoadError,
		stateForTileError,
		UNSUPPORTED_STATE,
		type SlotState
	} from '#lib/tiles/runtime.js';
	import { aspectOf, fitTile, frameRequest, roomFor, stageZoom } from '#lib/tiles/sizing.js';
	import { safeColour } from '#lib/tiles/preview.js';
	import { scrollbarWidth } from '#lib/util/scrollbar.js';

	interface Props {
		tile: DirectoryTile;
		canAdd: boolean;
		onCurrentPage: boolean;
		adding: boolean;
		onAdd: (open: boolean) => void;
		onGoTo: () => void;
		onClose: () => void;
	}
	let { tile, canAdd, onCurrentPage, adding, onAdd, onGoTo, onClose }: Props = $props();

	const id = $props.id();
	const PAD = 16;
	let seq = 0;

	let dialog: HTMLDialogElement;
	let viewport = $state<HTMLDivElement>();
	let width = $state(0);
	let height = $state(0);
	let status = $state<SlotState>({ kind: 'loading' });
	let frameSize = $state<Size | null>(null);

	// The tile's space inside the pane, drawn as the stage draws it (§6.1): one zoom, full height.
	const zone = $derived({
		width: Math.max(width - 2 * PAD, 1),
		height: Math.max(height - 2 * PAD, 1),
		centreX: width / 2,
		centreY: height / 2,
		compact: width <= 640
	});
	const zoom = $derived(stageZoom(zone));
	const request = $derived(
		frameRequest(roomFor(aspectOf({ sizing: tile.sizing, screenshots: tile.screenshots }, zone.width / zone.height), zone, zoom), tile.sizing)
	);
	const fit = $derived(fitTile(frameSize ?? request.want, zone, zoom, scrollbarWidth()));
	const background = $derived(safeColour(tile.backgroundColor) ?? 'var(--surface-raised)');

	let control: ReturnType<typeof tileSize> | null = null;
	$effect(() => {
		const req = request;
		if (!control) return;
		control.setLimits(req.limits);
		control.request(req.want);
	});

	onMount(() => {
		dialog.showModal();
		if (!browserSupported()) {
			status = UNSUPPORTED_STATE;
			return;
		}
		// A throwaway run: its own cache key, closed and forgotten when the pane goes.
		const key = `preview:${tile.uri}:${++seq}:${Math.random().toString(36).slice(2)}`;
		const stop = new AbortController();
		let running: Tile | null = null;
		let links: { stop(): void } | null = null;

		loadTileRecord(tile.uri, key).then(
			(t) => {
				if (stop.signal.aborted) {
					void t.close().catch(() => false);
					return;
				}
				running = t;
				const signal = stop.signal;
				t.addEventListener('load', () => (status = { kind: 'live' }), { signal });
				t.addEventListener('error', (ev) => (status = stateForTileError(ev)), { signal });
				t.addEventListener('stopped', (ev) => (status = stateForTileError(ev)), { signal });
				const el = t.renderContent();
				el.title = tile.name;
				Object.assign(el.style, { display: 'block', border: '0', width: '100%', height: '100%' });
				viewport?.querySelector('.frame-slot')?.append(el);
				control = tileSize(t, el, {
					width: 'tile',
					limits: request.limits,
					column: el.parentElement ?? undefined,
					apply: (size) => (frameSize = size)
				});
				control.request(request.want);
				links = tileLinks(t, { frame: el, open: askBeforeOpening() });
			},
			(error) => {
				if (!stop.signal.aborted) status = stateForLoadError(error);
			}
		);

		return () => {
			stop.abort();
			control?.stop();
			control = null;
			links?.stop();
			void running?.close().catch(() => false);
			forgetTile(key);
		};
	});
</script>

<dialog bind:this={dialog} class="preview" aria-labelledby="{id}-title" onclose={onClose}>
	<header>
		<h2 id="{id}-title"><span class="visually-hidden">Preview: </span>{tile.name}</h2>
		<div class="actions">
			{#if canAdd}
				{#if onCurrentPage}
					<button type="button" class="btn primary small" onclick={onGoTo}>Go to it</button>
				{:else}
					<button type="button" class="btn secondary small" disabled={adding} onclick={() => onAdd(false)}>{adding ? 'Adding…' : 'Add'}</button>
					<button type="button" class="btn primary small" disabled={adding} onclick={() => onAdd(true)}>Add &amp; open</button>
				{/if}
			{/if}
			<button type="button" class="btn quiet small close" aria-label="Close preview" onclick={() => dialog.close()}><X size={20} aria-hidden="true" /></button>
		</div>
	</header>
	<div class="viewport" bind:this={viewport} bind:clientWidth={width} bind:clientHeight={height}>
		<div class="tile" style:width="{fit.box.width}px" style:height="{fit.box.height}px" style:background>
			<!-- The window, in the tile's pixels: a shorter frame sits centred in it, a taller one scrolls. -->
			<div
				class="window"
				style:width="{fit.view.width}px"
				style:height="{fit.view.height}px"
				style:transform="scale({fit.scale})"
				style:overflow-y={fit.scrolls ? 'auto' : 'hidden'}
				class:hidden={status.kind !== 'live'}
			>
				<div
					class="frame-slot"
					style:width="{fit.frame.width}px"
					style:height="{fit.frame.height}px"
					style:margin-top="{fit.scrolls ? 0 : Math.max(0, (fit.view.height - fit.frame.height) / 2)}px"
				></div>
			</div>
			{#if status.kind === 'loading'}
				<span class="spinner" aria-label="Starting {tile.name}"></span>
			{:else if status.kind === 'error'}
				<p class="error" role="alert">{status.message}</p>
			{/if}
		</div>
	</div>
	<p class="note">A preview runs on its own: what you do here isn’t kept.</p>
	<Announcer scoped />
</dialog>

<style>
	.preview {
		display: flex;
		flex-direction: column;
		width: min(1100px, calc(100vw - 2 * var(--space-4)));
		height: min(820px, calc(100dvh - 2 * var(--space-4)));
		max-width: none;
		max-height: none;
		padding: 0;
		border: 0;
		border-radius: var(--radius-card);
		background: var(--surface);
		box-shadow: var(--shadow-lift);
		overflow: hidden;
	}
	.preview:not([open]) {
		display: none;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-3) var(--space-3) var(--space-5);
		border-bottom: 1px solid var(--line);
	}
	h2 {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1.2rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.close {
		padding: 0;
		width: var(--target);
	}
	.viewport {
		position: relative;
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
		background: var(--paper);
	}
	.tile {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-card);
		box-shadow: var(--shadow);
	}
	.window {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
		overflow-x: hidden;
		overscroll-behavior: contain;
	}
	.window.hidden {
		visibility: hidden;
	}
	.frame-slot :global(iframe) {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
	}
	.spinner {
		position: absolute;
		inset: 0;
		margin: auto;
		width: 28px;
		height: 28px;
		border: 3px solid color-mix(in srgb, var(--ink) 15%, transparent);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: spin 0.9s linear infinite;
	}
	.error {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		margin: 0;
		padding: var(--space-5);
		text-align: center;
		color: var(--muted);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-5);
		font-size: 0.8125rem;
		color: var(--muted);
		border-top: 1px solid var(--line);
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	@media (max-width: 640px) {
		.preview {
			width: 100vw;
			height: 100dvh;
			border-radius: 0;
		}
		header {
			padding-left: var(--space-4);
		}
	}
</style>
