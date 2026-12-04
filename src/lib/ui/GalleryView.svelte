<script lang="ts" module>
	/** A tile to glide to once the gallery is in view (after the directory closes). */
	export interface Reveal {
		page: string;
		key: string;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { newTid } from '#lib/at/ids.js';
	import { catalogueSettled, sharedCatalogue } from '#lib/directory/shared.js';
	import { addPage, removeTile } from '#lib/gallery/ops.js';
	import type { GalleryStore } from '#lib/gallery/store.svelte.js';
	import type { StageController, StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import { announce } from '#lib/util/announce.svelte.js';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import DotsBar from './DotsBar.svelte';
	import Rail from './Rail.svelte';
	import Stage from './Stage.svelte';
	import TabStrip from './TabStrip.svelte';

	interface Props {
		store: GalleryStore;
		editable: boolean;
		initialPage?: string;
		onOpenDirectory: () => void;
		/** localStorage key under which the last page and tile are remembered (own gallery only). */
		rememberAs?: string;
		/** Told the current page whenever it changes. */
		onPageChange?: (rkey: string | undefined) => void;
		/** Glide to this tile, then call onRevealed. */
		reveal?: Reveal | null;
		onRevealed?: () => void;
	}
	let { store, editable, initialPage, onOpenDirectory, rememberAs, onPageChange, reveal = null, onRevealed }: Props = $props();

	type Remembered = { page?: string; tile?: string };
	function recall(): Remembered {
		if (!rememberAs) return {};
		try {
			const v = JSON.parse(localStorage.getItem(rememberAs) ?? '{}');
			return typeof v === 'object' && v ? { page: typeof v.page === 'string' ? v.page : undefined, tile: typeof v.tile === 'string' ? v.tile : undefined } : {};
		} catch {
			return {};
		}
	}
	const remembered = recall();
	const lastTile = new Map<string, string>();
	if (remembered.page && remembered.tile) lastTile.set(remembered.page, remembered.tile);

	const compactQuery = new MediaQuery('max-width: 640px');
	const reducedMotion = new MediaQuery('prefers-reduced-motion: reduce');
	const compact = $derived(compactQuery.current);
	const catalogue = sharedCatalogue();

	let pageRkey = $state<string | undefined>(undefined);
	let controller = $state<StageController>();
	let wrap = $state<HTMLElement>();

	const pages = $derived(store.gallery.pages);
	const page = $derived(
		pages.find((p) => p.rkey === (pageRkey ?? initialPage ?? remembered.page)) ?? pages[0]
	);
	const pageIndex = $derived(page ? pages.indexOf(page) : -1);
	const items = $derived<StageItem[]>(
		(page?.tiles ?? []).map((t) => {
			const known = catalogue.byUri(t.uri);
			return {
				key: t.id,
				uri: t.uri,
				name: t.label ?? known?.name ?? '',
				emoji: t.emoji,
				preview: known ?? null,
				sizing: known?.sizing
			};
		})
	);
	const initialKey = $derived(page ? lastTile.get(page.rkey) : undefined);

	// Names and previews for tiles the directory feed doesn't list: looked up once the feed has loaded.
	$effect(() => {
		const uris = (page?.tiles ?? []).map((t) => t.uri);
		void catalogueSettled().then(() => {
			for (const uri of uris) void catalogue.ensure(uri);
		});
	});

	$effect(() => {
		const rkey = page?.rkey;
		untrack(() => onPageChange?.(rkey));
	});

	$effect(() => {
		const target = reveal;
		const stage = controller;
		if (!target || !stage) return;
		if (page?.rkey !== target.page) {
			// Land straight on the tile when its page comes in.
			lastTile.set(target.page, target.key);
			untrack(() => selectPage(target.page));
			return;
		}
		const index = stage.items.findIndex((it) => it.key === target.key);
		if (index < 0) return;
		untrack(() => {
			stage.goTo(index);
			onRevealed?.();
		});
	});

	function remember(tile: string | undefined) {
		if (!page) return;
		if (tile) lastTile.set(page.rkey, tile);
		if (!rememberAs) return;
		try {
			localStorage.setItem(rememberAs, JSON.stringify({ page: page.rkey, tile }));
		} catch {
			// storage full or blocked: nothing to remember
		}
	}

	function showPage(rkey: string, direction: 1 | -1) {
		const target = pages.findIndex((p) => p.rkey === rkey);
		if (target < 0 || pages[target] === page) return;
		pageRkey = rkey;
		announce(`Page ${pages[target].name}, ${target + 1} of ${pages.length}`);
		const motion = reducedMotion.current
			? { keyframes: [{ opacity: 0.35 }, { opacity: 1 }], duration: 150 }
			: {
					keyframes: [
						{ transform: `translateY(${direction * 56}px)`, opacity: 0 },
						{ transform: 'none', opacity: 1 }
					],
					duration: 350
				};
		wrap?.animate(motion.keyframes, { duration: motion.duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
	}

	function stepPage(step: 1 | -1) {
		const next = pages[pageIndex + step];
		if (next) showPage(next.rkey, step);
	}

	function selectPage(rkey: string) {
		const target = pages.findIndex((p) => p.rkey === rkey);
		showPage(rkey, target >= pageIndex ? 1 : -1);
	}

	let announcedOnce = false;
	function onIndexChange(index: number, item: StageItem | undefined) {
		remember(item?.key);
		if (!announcedOnce) {
			announcedOnce = true;
			return;
		}
		const total = items.length;
		announce(item && controller ? `${controller.nameOf(item)}, ${index + 1} of ${total}` : 'Add tiles');
	}

	async function newPage() {
		const now = new Date().toISOString();
		const rkey = newTid();
		const ok = await store.apply(addPage({ rkey, name: 'New page', tiles: [], createdAt: now, updatedAt: now }, pageIndex + 1));
		if (ok) showPage(rkey, 1);
	}

	let removing = $state<StageItem | null>(null);
	let confirmRemove = $state<ConfirmDialog>();

	async function remove(item: StageItem) {
		if (!page || !confirmRemove) return;
		removing = item;
		const target = page;
		const name = controller?.nameOf(item) ?? item.name;
		const ok = await confirmRemove.open();
		removing = null;
		if (!ok) return;
		if (await store.apply(removeTile(target.rkey, item.key))) announce(`Removed ${name} from ${target.name}`);
	}
</script>

<div class="gallery" class:compact>
	{#if !compact}
		<Rail
			{pages}
			current={page?.rkey}
			{editable}
			horizontal={false}
			onSelect={selectPage}
			onStep={stepPage}
			onAddPage={editable ? newPage : undefined}
		/>
	{/if}

	<div class="main">
		{#if !compact && controller && page}
			<TabStrip {controller} pageName={page.name} />
		{/if}

		<div class="stage-wrap" bind:this={wrap}>
			{#if page}
				<Stage
					bind:controller
					{items}
					{editable}
					pageKey={page.rkey}
					pageName={page.name}
					{initialKey}
					plusHint={items.length === 0 ? 'Add your first tile' : undefined}
					onAdd={onOpenDirectory}
					{onIndexChange}
					onPageStep={stepPage}
					onRemove={editable ? remove : undefined}
				/>
				{#if !editable && items.length === 0}
					<p class="empty">Nothing on this page yet.</p>
				{/if}
			{/if}
		</div>

		{#if compact && controller}
			<DotsBar {controller} />
		{/if}
	</div>

	{#if compact && (pages.length > 1 || editable)}
		<Rail
			{pages}
			current={page?.rkey}
			{editable}
			horizontal={true}
			onSelect={selectPage}
			onStep={stepPage}
			onAddPage={editable ? newPage : undefined}
		/>
	{/if}
</div>

<ConfirmDialog
	bind:this={confirmRemove}
	title="Remove ‘{removing ? (controller?.nameOf(removing) ?? removing.name) : 'this tile'}’ from {page?.name ?? 'this page'}?"
	body="It stays published; it just leaves this page."
	confirmLabel="Remove"
	danger
/>

<style>
	.gallery {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		min-height: 0;
		height: 100%;
	}
	.gallery.compact {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
	}
	.main {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.stage-wrap {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.empty {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		margin: 0;
		color: var(--muted);
		pointer-events: none;
	}
</style>
