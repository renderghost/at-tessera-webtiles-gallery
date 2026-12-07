<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import type { Tile } from '@dasl/tile-loader';
	import { tileLinks } from '@dasl/tile-loader/link';
	import { tileSize, type TileSizeControl } from '@dasl/tile-loader/size';
	import { FrameHost } from '#lib/tiles/frame-host.js';
	import { askBeforeOpening } from '#lib/tiles/link-prompt.js';
	import { CARD_BAR, cardFor, layoutStrip, onStage, safeZone, type SlotLayout } from '#lib/tiles/geometry.js';
	import { browserSupported, type SlotAction, type SlotState } from '#lib/tiles/runtime.js';
	import { aspectOf, hasDeclaredSize, placeTile, widthOf, type CardLook, type TilePlacement } from '#lib/tiles/sizing.js';
	import { safeColour } from '#lib/tiles/preview.js';
	import { scrollbarWidth } from '#lib/util/scrollbar.js';
	import { SeenStore } from '#lib/tiles/seen.js';
	import { connection } from '#lib/util/connection.svelte.js';
	import { StageController, type StageItem, type StageTile } from '#lib/tiles/stage-controller.svelte.js';
	import CardControls from './CardControls.svelte';
	import { SWITCHES_MIN_WIDTH } from './card-look';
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
		/** The owner's: a card's width or height chosen from its bar (issue #7). Without it, bars show only names. */
		onLook?: (key: string, change: CardLook) => void;
		/** The owner's: the tile menu, opened from a card's ⋯. */
		onMenu?: (key: string, x: number, y: number, opener: HTMLElement) => void;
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
		onLook,
		onMenu,
		controller = $bindable()
	}: Props = $props();


	let root = $state<HTMLElement>();
	let layer = $state<HTMLDivElement>();
	let host: FrameHost | null = null;
	let hostReady = $state(false);
	let width = $state(0);
	let height = $state(0);
	let hint = $state(false);
	const askLink = askBeforeOpening();

	const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
	const sizeControls = new Map<string, TileSizeControl>();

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
	/** The most room a card has: every card is this tall; its width follows its tile (issue #7). */
	const room = $derived(cardFor(zone));
	/** That room under a card's bar: the most a tile is offered. */
	const tileRoom = $derived({ width: room.width, height: Math.max(1, room.height - CARD_BAR) });
	/** The browser's scroll bar: a card shaped to a tile that scrolls down is that much wider. */
	const gutter = scrollbarWidth();

	const sizingOf = (item: StageItem) => item.sizing ?? stage.sizings[item.uri];
	const sizedOf = (item: StageItem) => hasDeclaredSize(sizingOf(item));
	const nameOf = (item: StageItem) => stage.nameOf(item);
	/** A tile's card width and the size it runs at, for its width and height settings. */
	const placementOf = (item: StageItem) => placeTile(item, sizingOf(item), tileRoom, gutter);
	/** The tile's own shape, for picking its screenshot. */
	const shapeOf = (item: StageItem) =>
		aspectOf({ sizing: sizingOf(item), screenshots: item.preview?.screenshots }, placementOf(item).width / tileRoom.height);
	/** The card's fill: the tile's declared colour (directory, else manifest), checked. */
	const fillColour = (item: StageItem) => safeColour(item.preview?.backgroundColor) ?? safeColour(stage.backgrounds[item.uri]);
	/** The colour the stage takes a soft tint of while the tile is current. */
	const tintOf = (item: StageItem | undefined) => (item ? (fillColour(item) ?? safeColour(item.preview?.themeColor)) : undefined);

	// Each tile's frame: as the loader settled it, else as it is offered.
	const frames = $derived(stage.items.map((it) => stage.frameSizes[it.key] ?? placementOf(it).run));
	const boxes = $derived([...stage.items.map((it) => ({ width: placementOf(it).width, height: room.height })), ...(stage.trailing ? [room] : [])]);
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

	// Distances between slot centres at rest, step by step, for turning drags into positions.
	$effect(() => {
		const settled = layoutStrip(boxes, untrack(() => stage.index), zone);
		stage.steps = settled.slice(1).map((l, i) => l.x - settled[i].x);
		stage.pitch = zone.width;
	});

	$effect(() => {
		const i = stage.index;
		untrack(() => onIndexChange?.(i, stage.items[i]));
	});

	// Moving on from a focused control in a card's bar: the old bar goes inert, so the keyboard follows to the same
	// control on the new card, else its ⋯, rather than falling back to the top of the page.
	let carried: string | null | undefined;
	$effect.pre(() => {
		void stage.index;
		const active = document.activeElement;
		const inBar = active instanceof HTMLElement && !!root?.contains(active) && !!active.closest('[data-testid="card-bar"]');
		carried = inBar ? active.getAttribute('aria-label') : undefined;
	});
	$effect(() => {
		const i = stage.index;
		const label = carried;
		carried = undefined;
		if (label === undefined) return;
		untrack(() => {
			const bar = root?.querySelector(`[data-slot="${i}"] [data-testid="card-bar"]:not([inert])`);
			const buttons = [...(bar?.querySelectorAll('button') ?? [])];
			const same = buttons.find((b) => b.getAttribute('aria-label') === label);
			(same ?? buttons.find((b) => b.getAttribute('aria-haspopup') === 'menu'))?.focus();
		});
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
		const stageWidth = width;
		for (const key of host.keys()) {
			const slot = slotFor(key, lay);
			const frame = slot ? frames[slot.index] : undefined;
			if (!slot || !frame) {
				// On another page: out of sight, at the size it had, so it keeps its layout and scroll.
				host.hide(key);
				continue;
			}
			const state = stage.stateOf(key);
			// The tile's window is the card under its bar.
			host.place(key, {
				x: slot.x,
				y: slot.y + CARD_BAR / 2,
				cardWidth: slot.width,
				cardHeight: Math.max(1, slot.height - CARD_BAR),
				frameWidth: frame.width,
				frameHeight: frame.height,
				gutter,
				visible: state.kind === 'live' && onStage(slot, stageWidth),
				interactive: atRest && slot.index === stage.index,
				dim: slot.distance > 0.5
			});
		}
	});

	// Every live tile is told its size again when the room changes (a resize, a rotation) or its look does.
	$effect(() => {
		const wanted = new Map(stage.items.map((it) => [it.key, placementOf(it)]));
		untrack(() => {
			for (const [key, control] of sizeControls) {
				const placement = wanted.get(key);
				if (placement) offerTo(control, placement);
			}
		});
	});

	/** Locks a tile to one size: its own requests to resize are answered with the same size (issue #5). */
	function offerTo(control: TileSizeControl, placement: TilePlacement) {
		control.setLimits(placement.limits);
		control.request(placement.run);
	}

	function attach(tile: StageTile, frame: HTMLIFrameElement, item: StageItem) {
		const t = tile as unknown as Tile;
		const key = item.key;
		// The item as it is now, not as it was when the tile started: its view may have changed while it loaded.
		const placement = placementOf(stage.items.find((it) => it.key === key) ?? item);
		const control = tileSize(t, frame, {
			width: 'tile',
			limits: placement.limits,
			column: frame.parentElement ?? undefined,
			apply: (size) => stage.setFrameSize(key, size)
		});
		offerTo(control, placement);
		const links = tileLinks(t, { frame, open: askLink });
		sizeControls.set(key, control);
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
		// The running tile's card, its fill and scroll bars included, is the tile's: it starts no drag.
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
		// Over the running tile's card (its fill and scroll bars too), a sideways swipe scrolls the card.
		if ((e.target as Element | null)?.closest?.('.frame-wrap:not([inert])')) return;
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

	/** How much of the current tile's colour the stage behind the cards takes: a soft tint of the page (issue #5). */
	const TINT = 14;
	/** The stage's tint: the current tile's colour, blending into the next one's as you swipe. */
	const tint = $derived.by(() => {
		const pos = Math.min(Math.max(stage.position, 0), Math.max(stage.count - 1, 0));
		const k = Math.floor(pos);
		const t = pos - k;
		const [ca, cb] = [tintOf(stage.items[k]), tintOf(stage.items[k + 1])];
		if (!ca && (!cb || t < 0.001)) return 'var(--paper)';
		const a = ca ?? 'var(--paper)';
		const b = cb ?? 'var(--paper)';
		const colour = t < 0.001 || a === b ? a : `color-mix(in oklab, ${a} ${Math.round((1 - t) * 1000) / 10}%, ${b})`;
		return `color-mix(in oklab, var(--paper) ${100 - TINT}%, ${colour})`;
	});

	const slotTransform = (l: SlotLayout) =>
		`translate(${l.x - l.width / 2}px, ${l.y - l.height / 2}px) scale(${l.scale})`;
	const slotOpacity = (l: SlotLayout) => 1 - 0.28 * Math.min(l.distance, 1);
	/** A slot is drawn while any of it is on the stage or half a stage from it, and always beside the current one. */
	const drawn = (l: SlotLayout) => l.distance <= 1 || onStage(l, width, width / 2);

	function openMenu(key: string, opener: HTMLElement) {
		const r = opener.getBoundingClientRect();
		onMenu?.(key, r.left, r.bottom + 4, opener);
	}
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
	style:background-color={tint}
>
	<div class="strip">
		{#each layout as l (l.index < stage.items.length ? stage.items[l.index].key : '+')}
			{#if drawn(l)}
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
						<SlotPreview
							{item}
							name={nameOf(item)}
							status={offered(stage.stateOf(item.key))}
							aspect={shapeOf(item)}
							colour={fillColour(item)}
							current={l.index === stage.index}
							onAction={(action) => act(item, action)}
						>
							{#snippet controls()}
								{#if onLook}
									<CardControls
										name={nameOf(item)}
										sized={sizedOf(item)}
										width={widthOf(item.cardWidth, sizedOf(item))}
										view={item.view === 'actual' && sizedOf(item) ? 'actual' : 'fill'}
										switches={stage.knowsSizing(item) && !zone.compact && l.width >= SWITCHES_MIN_WIDTH}
										onWidth={(w) => onLook(item.key, { cardWidth: w })}
										onView={(v) => onLook(item.key, { view: v })}
										onMenu={(opener) => openMenu(item.key, opener)}
									/>
								{/if}
							{/snippet}
						</SlotPreview>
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
		/* Under the card's bar: only its lower corners are the card's. */
		border-radius: 0 0 var(--radius-card) var(--radius-card);
		overflow: hidden;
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
