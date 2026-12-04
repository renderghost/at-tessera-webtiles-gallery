<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import type { Tile } from '@dasl/tile-loader';
	import { tileLinks } from '@dasl/tile-loader/link';
	import { tileSize, type TileSizeControl } from '@dasl/tile-loader/size';
	import { FrameHost } from '#lib/tiles/frame-host.js';
	import { askBeforeOpening } from '#lib/tiles/link-prompt.js';
	import { boxFor, layoutStrip, safeZone, type SlotLayout } from '#lib/tiles/geometry.js';
	import { browserSupported, type SlotAction, type SlotState } from '#lib/tiles/runtime.js';
	import { aspectOf, fitTile, frameRequest, roomFor, stageZoom } from '#lib/tiles/sizing.js';
	import { safeColour } from '#lib/tiles/preview.js';
	import { SeenStore } from '#lib/tiles/seen.js';
	import { connection } from '#lib/util/connection.svelte.js';
	import { StageController, type StageItem, type StageTile } from '#lib/tiles/stage-controller.svelte.js';
	import FocusHint from './FocusHint.svelte';
	import PlusCard from './PlusCard.svelte';
	import SlotPreview from './SlotPreview.svelte';

	interface Props {
		items: StageItem[];
		editable: boolean;
		pageKey: string;
		pageName: string;
		/** The tile to land on when this page is shown. */
		initialKey?: string;
		plusHint?: string;
		onAdd: () => void;
		onIndexChange?: (index: number, item: StageItem | undefined) => void;
		onPageStep?: (step: 1 | -1) => void;
		onRemove?: (item: StageItem) => void;
		/** ⌥←/⌥→: move the tile in front of you one place (§5.4). */
		onReorder?: (step: 1 | -1) => void;
		/** ⌥↑/⌥↓: move the page you're on one place. */
		onPageReorder?: (step: 1 | -1) => void;
		/** Every entry in the gallery, on any page: a live tile whose entry has gone is closed. */
		keep?: ReadonlySet<string>;
		/** Exposes the controller to the shell (tab strip, dots). */
		controller?: StageController;
	}

	let {
		items,
		editable,
		pageKey,
		pageName,
		initialKey,
		plusHint,
		onAdd,
		onIndexChange,
		onPageStep,
		onRemove,
		onReorder,
		onPageReorder,
		keep,
		controller = $bindable()
	}: Props = $props();

	const PLUS_ASPECT = 3 / 4;
	const RENDER_DISTANCE = 2.75;
	const FRAME_DISTANCE = 1.75;

	let root = $state<HTMLElement>();
	let layer = $state<HTMLDivElement>();
	let host: FrameHost | null = null;
	let hostReady = $state(false);
	let width = $state(0);
	let height = $state(0);
	let hint = $state(false);
	const askLink = askBeforeOpening();

	const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
	const sizeControls = new Map<string, { item: StageItem; control: TileSizeControl }>();

	const stage = new StageController({
		host: () => host,
		reducedMotion: () => reduced?.matches ?? false,
		unsupported: !browserSupported(),
		attach,
		seen: new SeenStore()
	});
	controller = stage;
	stage.onVerticalSwipe = (step) => onPageStep?.(step);

	const zone = $derived(safeZone({ width: Math.max(width, 1), height: Math.max(height, 1) }, { top: 0, right: 0, bottom: 0, left: 0 }));
	const fallbackAspect = $derived(zone.width / zone.height);

	/** One zoom for every tile on this stage (§6.1). */
	const zoom = $derived(stageZoom(zone));

	const sizingOf = (item: StageItem) => item.sizing ?? stage.sizings[item.uri];
	const nameOf = (item: StageItem) => stage.nameOf(item);
	/** The shape to offer a tile: declared, else from screenshots, else the safe zone's. */
	const requestAspect = (item: StageItem) =>
		aspectOf({ sizing: sizingOf(item), screenshots: item.preview?.screenshots }, fallbackAspect);
	/** What a tile is offered, in its own pixels: its full-height box at the zoom, within its limits (§6.3). */
	const offer = (item: StageItem) => frameRequest(roomFor(requestAspect(item), zone, zoom), sizingOf(item));
	/** The colour above and below a fixed-size tile shorter than its box, checked. */
	const bandColour = (item: StageItem) =>
		safeColour(item.preview?.backgroundColor) ??
		safeColour(stage.backgrounds[item.uri]) ??
		safeColour(item.preview?.themeColor) ??
		'var(--surface-raised)';

	// Each tile's frame (as settled, else as offered) drawn at the zoom, in a full-height box.
	const fits = $derived(stage.items.map((it) => fitTile(stage.frameSizes[it.key] ?? offer(it).want, zone, zoom)));
	const boxes = $derived([...fits.map((f) => f.box), ...(stage.trailing ? [boxFor(PLUS_ASPECT, zone)] : [])]);
	const layout = $derived(layoutStrip(boxes, stage.position, zone));
	const count = $derived(stage.count);

	// Items, the + card and the page: the strip follows them, keeping the current tile.
	let shownPage: string | undefined;
	$effect.pre(() => {
		const list = items;
		const trailing = editable ? 1 : 0;
		const page = pageKey;
		const landOn = initialKey;
		untrack(() => {
			stage.trailing = trailing;
			if (page !== shownPage) {
				shownPage = page;
				stage.setItems(list, landOn ?? null);
			} else {
				stage.setItems(list);
			}
		});
	});

	// Distance between slot centres at rest, for turning drags into positions.
	$effect(() => {
		const i = stage.index;
		const settled = layoutStrip(boxes, i, zone);
		const other = settled[i + 1] ?? settled[i - 1];
		stage.pitch = other && settled[i] ? Math.abs(other.x - settled[i].x) : zone.width;
	});

	$effect(() => {
		const i = stage.index;
		untrack(() => onIndexChange?.(i, stage.items[i]));
	});

	// Offline (§10): tiles that aren't running wait for a connection, and start when it's back.
	$effect(() => {
		const offline = !connection.online;
		untrack(() => stage.setOffline(offline));
	});

	// An updated tile is news until it has been the current tile, running, for 2 s (§5.6).
	const SEEN_AFTER_MS = 2000;
	$effect(() => {
		const item = stage.items[stage.index];
		if (!item || !stage.isUpdated(item) || stage.stateOf(item.key).kind !== 'live') return;
		const uri = item.uri;
		const timer = setTimeout(() => stage.acknowledge(uri), SEEN_AFTER_MS);
		return () => clearTimeout(timer);
	});

	// Reduced motion: the strip jumps, so the new view fades in instead.
	let lastIndex = -1;
	$effect(() => {
		const i = stage.index;
		if (lastIndex !== -1 && i !== lastIndex && reduced?.matches && root) {
			root.querySelector('.strip')?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
		}
		lastIndex = i;
	});

	$effect(() => {
		const entries = keep;
		if (entries) untrack(() => stage.retain(entries));
	});

	/** The slot of the entry `key`, if it is on this page. */
	function slotFor(key: string, lay: SlotLayout[]): SlotLayout | undefined {
		const i = stage.items.findIndex((it) => it.key === key);
		return i < 0 ? undefined : lay[i];
	}

	// Every frame of the persistent layer goes on its slot, every frame of the strip's motion.
	$effect(() => {
		if (!hostReady || !host) return;
		void stage.mounts;
		const lay = layout;
		const atRest = Math.abs(stage.position - stage.index) < 0.001;
		for (const key of host.keys()) {
			const slot = slotFor(key, lay);
			const item = slot ? stage.items[slot.index] : undefined;
			const fit = slot ? fits[slot.index] : undefined;
			if (!slot || !item || !fit) {
				host.place(key, {
					x: -10000,
					y: -10000,
					width: 1,
					height: 1,
					scale: 1,
					frameWidth: 1,
					frameHeight: 1,
					viewWidth: 1,
					viewHeight: 1,
					scrolls: false,
					visible: false,
					interactive: false,
					dim: true
				});
				continue;
			}
			const state = stage.stateOf(key);
			host.place(key, {
				x: slot.x,
				y: slot.y,
				width: slot.width * slot.scale,
				height: slot.height * slot.scale,
				scale: fit.scale * slot.scale,
				frameWidth: fit.frame.width,
				frameHeight: fit.frame.height,
				viewWidth: fit.view.width,
				viewHeight: fit.view.height,
				scrolls: fit.scrolls,
				background: bandColour(item),
				visible: state.kind === 'live' && slot.distance < FRAME_DISTANCE,
				interactive: atRest && slot.index === stage.index,
				dim: slot.distance > 0.5
			});
		}
	});

	// Offer every live tile its box again when the safe zone changes.
	$effect(() => {
		void zone;
		untrack(() => {
			for (const { item, control } of sizeControls.values()) {
				const req = offer(item);
				control.setLimits(req.limits);
				control.request(req.want);
			}
		});
	});

	function attach(tile: StageTile, frame: HTMLIFrameElement, item: StageItem) {
		const t = tile as unknown as Tile;
		const key = item.key;
		const req = offer(item);
		const control = tileSize(t, frame, {
			width: 'tile',
			limits: req.limits,
			column: frame.parentElement ?? undefined,
			apply: (size) => stage.setFrameSize(key, size)
		});
		control.request(req.want);
		const links = tileLinks(t, { frame, open: askLink });
		sizeControls.set(key, { item, control });
		return () => {
			control.stop();
			links.stop();
			sizeControls.delete(key);
		};
	}

	/** A read-only stage can't remove a tile, so it doesn't offer to. */
	function offered(state: SlotState): SlotState {
		return state.kind === 'error' && state.action === 'remove' && !onRemove ? { ...state, action: 'none' } : state;
	}

	function act(item: StageItem, action: SlotAction) {
		if (action === 'retry') stage.retry(item.key);
		else if (action === 'reload-app') location.reload();
		else if (action === 'remove') onRemove?.(item);
	}

	// ---- input ----

	function busyElement(el: Element | null): boolean {
		if (!el) return false;
		if (el instanceof HTMLIFrameElement) return true;
		if (el.closest('dialog[open], [role="menu"]')) return true;
		return el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
	}

	/** ⌥ and an arrow: reorder rather than move. True when it was one. */
	function reorderKey(e: KeyboardEvent): boolean {
		if (e.shiftKey) return false;
		const tile = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		const page = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
		if (tile && onReorder) onReorder(tile);
		else if (page && onPageReorder) onPageReorder(page);
		else return false;
		return true;
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
		if (document.querySelector('dialog[open]')) return;
		const active = document.activeElement;
		if (busyElement(active)) return;
		if (e.altKey) {
			if (reorderKey(e)) e.preventDefault();
			return;
		}
		switch (e.key) {
			case 'ArrowRight':
				stage.next();
				break;
			case 'ArrowLeft':
				stage.prev();
				break;
			case 'Home':
				stage.goTo(0);
				break;
			case 'End':
				stage.goTo(stage.count - 1);
				break;
			case 'ArrowDown':
				if (!onPageStep) return;
				onPageStep(1);
				break;
			case 'ArrowUp':
				if (!onPageStep) return;
				onPageStep(-1);
				break;
			case 'Enter': {
				if (active && active !== document.body && active !== root) return;
				const item = stage.current;
				const frame = item && stage.stateOf(item.key).kind === 'live' ? host?.frameOf(item.key) : undefined;
				if (!frame) return;
				frame.focus();
				break;
			}
			default:
				return;
		}
		e.preventDefault();
	}

	let pointer: number | null = null;
	let suppressClick = false;

	function onpointerdown(e: PointerEvent) {
		if (pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
		// The running tile's window, bands and scroll bar included, is the tile's: it starts no drag.
		if ((e.target as Element | null)?.closest?.('.frame-wrap:not([inert])')) return;
		pointer = e.pointerId;
		stage.dragStart(e.clientX, e.clientY, e.timeStamp);
	}

	function onpointermove(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		stage.dragMove(e.clientX, e.clientY, e.timeStamp);
		if (root && !root.hasPointerCapture(e.pointerId) && Math.hypot(e.movementX, e.movementY) >= 0 && stage.dragging) {
			const moved = Math.abs(stage.position - Math.round(stage.position)) > 0;
			if (moved) root.setPointerCapture(e.pointerId);
		}
	}

	function onpointerup(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		pointer = null;
		const kind = stage.dragEnd(e.timeStamp);
		if (kind !== 'tap') {
			suppressClick = true;
			setTimeout(() => (suppressClick = false), 0);
			return;
		}
		const target = e.target as Element | null;
		if (!target || target.closest('button, a, input')) return;
		const shield = target.closest('.frame-wrap') as HTMLElement | null;
		let index: number | undefined;
		if (shield?.dataset.key) index = slotFor(shield.dataset.key, layout)?.index;
		else {
			const slot = target.closest('[data-slot]') as HTMLElement | null;
			if (slot) index = Number(slot.dataset.slot);
		}
		if (index !== undefined && Number.isFinite(index) && index !== stage.index) stage.goTo(index);
	}

	function onpointercancel(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		pointer = null;
		stage.dragCancel();
	}

	function onclickcapture(e: MouseEvent) {
		if (suppressClick) {
			e.stopPropagation();
			e.preventDefault();
		}
	}

	function onwheel(e: WheelEvent) {
		if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
		e.preventDefault();
		const px = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaMode === 2 ? e.deltaX * width : e.deltaX;
		stage.wheel(px, 0, e.timeStamp);
	}

	function onblur() {
		setTimeout(() => {
			const active = document.activeElement;
			hint = active instanceof HTMLIFrameElement && !!layer?.contains(active);
		}, 0);
	}

	onMount(() => {
		if (!layer || !root) return;
		host = new FrameHost(layer);
		hostReady = true;
		stage.settle();
		const el = root;
		el.addEventListener('wheel', onwheel, { passive: false });
		el.addEventListener('click', onclickcapture, true);
		return () => {
			el.removeEventListener('wheel', onwheel);
			el.removeEventListener('click', onclickcapture, true);
		};
	});

	onDestroy(() => {
		stage.destroy();
	});

	const slotTransform = (l: SlotLayout) =>
		`translate(${l.x - l.width / 2}px, ${l.y - l.height / 2}px) scale(${l.scale})`;
	const slotOpacity = (l: SlotLayout) => 1 - 0.28 * Math.min(l.distance, 1);
</script>

<svelte:window {onkeydown} {onblur} onfocus={() => (hint = false)} />

<section
	bind:this={root}
	class="stage"
	aria-roledescription="carousel"
	aria-label="{pageName} tiles"
	bind:clientWidth={width}
	bind:clientHeight={height}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	{onpointercancel}
	data-testid="stage"
	data-index={stage.index}
	data-settled={Math.abs(stage.position - stage.index) < 0.001 ? 'true' : 'false'}
>
	<div class="strip">
		{#each layout as l (l.index < stage.items.length ? stage.items[l.index].key : '+')}
			{#if l.distance <= RENDER_DISTANCE}
				{@const item = stage.items[l.index]}
				<div
					class="slot"
					class:current={l.index === stage.index}
					data-slot={l.index}
					role="group"
					aria-roledescription="slide"
					aria-label="{l.index + 1} of {count}: {item ? nameOf(item) : 'Add tiles'}"
					style:width="{l.width}px"
					style:height="{l.height}px"
					style:transform={slotTransform(l)}
					style:opacity={slotOpacity(l)}
					data-testid={item ? 'slot' : 'plus-slot'}
					data-key={item?.key}
					data-state={item ? stage.stateOf(item.key).kind : undefined}
				>
					{#if item}
						{@const fit = fits[l.index]}
						<SlotPreview
							{item}
							name={nameOf(item)}
							status={offered(stage.stateOf(item.key))}
							aspect={fit.frame.width / fit.frame.height}
							fill={Math.min(1, fit.frame.height / fit.view.height)}
							background={bandColour(item)}
							onAction={(action) => act(item, action)}
						/>
					{:else}
						<PlusCard {onAdd} hint={plusHint} current={l.index === stage.index} />
					{/if}
				</div>
			{/if}
		{/each}
	</div>
	<div class="frames" bind:this={layer}></div>
	<FocusHint visible={hint} />
</section>


<style>
	.stage {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		contain: strict;
	}
	.strip,
	.frames {
		position: absolute;
		inset: 0;
	}
	.frames {
		pointer-events: none;
	}
	.slot {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: center;
		will-change: transform;
	}
	.frames :global(.frame-wrap) {
		pointer-events: auto;
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--surface-raised);
		transition: opacity 200ms ease;
		will-change: transform;
	}
	.frames :global(.frame-wrap iframe) {
		background: transparent;
	}
	@media (prefers-reduced-motion: reduce) {
		.frames :global(.frame-wrap) {
			transition-duration: 150ms;
		}
	}
</style>
