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
	import { homePage } from '#lib/gallery/model.js';
	import ArrowBendUpRight from 'phosphor-svelte/lib/ArrowBendUpRight';
	import ArrowCounterClockwise from 'phosphor-svelte/lib/ArrowCounterClockwise';
	import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
	import Smiley from 'phosphor-svelte/lib/Smiley';
	import Trash from 'phosphor-svelte/lib/Trash';
	import {
		addPage,
		deletePage,
		movePage,
		moveTile,
		moveTileToPage,
		removeTile,
		renamePage,
		renameTile,
		setPageEmoji,
		setTileEmoji
	} from '#lib/gallery/ops.js';
	import type { GalleryStore } from '#lib/gallery/store.svelte.js';
	import type { StageController, StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import { announce } from '#lib/util/announce.svelte.js';
	import { deletePageTitle, removeTileTitle } from '#lib/util/copy.js';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
	import DotsBar from './DotsBar.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import MovePageMenu from './MovePageMenu.svelte';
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
	const entryKeys = $derived(new Set(pages.flatMap((p) => p.tiles.map((t) => t.id))));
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

	let renaming = $state<string | null>(null);

	async function newPage() {
		const now = new Date().toISOString();
		const rkey = newTid();
		const ok = await store.apply(addPage({ rkey, name: 'New page', tiles: [], createdAt: now, updatedAt: now }, pageIndex + 1));
		if (!ok) return;
		showPage(rkey, 1);
		renaming = rkey;
	}

	async function renamePageTo(rkey: string, name: string) {
		if (await store.apply(renamePage(rkey, name))) announce(`Renamed page to ${name}`);
	}

	async function setEmoji(rkey: string, emoji: string | undefined) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target || !(await store.apply(setPageEmoji(rkey, emoji)))) return;
		announce(emoji ? `${target.name} now shows ${emoji}` : `Removed the emoji from ${target.name}`);
	}

	let deleting = $state<{ name: string; tiles: number } | null>(null);
	let confirmDelete = $state<ConfirmDialog>();

	async function removePage(rkey: string) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target || !confirmDelete) return;
		deleting = { name: target.name, tiles: target.tiles.length };
		const ok = await confirmDelete.open();
		deleting = null;
		if (!ok) return;
		const index = pages.indexOf(target);
		const wasCurrent = target === page;
		const lastOne = pages.length === 1;
		const now = new Date().toISOString();
		const home = lastOne ? homePage(newTid(), now) : undefined;
		// Where to land when the page in view goes: the next page, else the one before, else the new Home.
		const landing = home?.rkey ?? (pages[index + 1] ?? pages[index - 1])?.rkey;
		if (!(await store.apply(deletePage(rkey, home)))) return;
		if (wasCurrent && landing) pageRkey = landing;
		announce(`Deleted page ${target.name}`);
	}

	// The tile menu (§5.3): opened from a tab or the tile's name, by right-click, Shift+F10 or a held finger.
	interface TileAnchor {
		key: string;
		x: number;
		y: number;
		opener: HTMLElement;
	}
	let tileMenu = $state<TileAnchor | null>(null);
	let tilePicking = $state<TileAnchor | null>(null);
	let moving = $state<TileAnchor | null>(null);
	let tileRenaming = $state<string | null>(null);

	const itemOf = (key: string | undefined) => (key ? items.find((it) => it.key === key) : undefined);
	const entryOf = (key: string | undefined) => (key ? page?.tiles.find((t) => t.id === key) : undefined);
	const nameOfKey = (key: string) => {
		const item = itemOf(key);
		return item ? (controller?.nameOf(item) ?? item.name) : 'this tile';
	};

	const tileMenuItems = $derived.by<MenuItem[]>(() => {
		// Captured now: the menu closes before an item's action runs.
		const anchor = tileMenu;
		const item = itemOf(anchor?.key);
		if (!anchor || !item) return [];
		const entry = entryOf(item.key);
		return [
			{ label: 'Rename', icon: PencilSimple, action: () => (tileRenaming = item.key) },
			...(entry?.label ? [{ label: 'Reset name', icon: ArrowCounterClockwise, action: () => void renameTileTo(item.key, undefined) }] : []),
			{ label: 'Emoji', icon: Smiley, action: () => (tilePicking = belowOrAbove(anchor)) },
			...(pages.length > 1 ? [{ label: 'Move to page…', icon: ArrowBendUpRight, action: () => (moving = anchor) }] : []),
			{ label: 'Remove from page', icon: Trash, danger: true, action: () => void remove(item) }
		];
	});

	/** The emoji picker opens under the opener, or above it when there's no room below. */
	function belowOrAbove(anchor: TileAnchor): TileAnchor {
		const r = anchor.opener.getBoundingClientRect();
		const below = r.bottom + 4;
		return { ...anchor, x: r.left, y: below + 428 > innerHeight ? Math.max(8, r.top - 428) : below };
	}

	function openTileMenu(key: string, x: number, y: number, opener: HTMLElement) {
		if (!editable) return;
		tileMenu = { key, x, y, opener };
	}

	function refocus(anchor: TileAnchor | null) {
		if (anchor?.opener.isConnected) anchor.opener.focus();
	}

	// Each reads its anchor before clearing it: a menu's item runs after the menu has closed.
	function closeTileMenu(restore: boolean) {
		const anchor = tileMenu;
		tileMenu = null;
		if (restore) refocus(anchor);
	}
	function closeMoving(restore: boolean) {
		const anchor = moving;
		moving = null;
		if (restore) refocus(anchor);
	}
	function closePicker() {
		const anchor = tilePicking;
		tilePicking = null;
		refocus(anchor);
	}
	/** Bound to its tile now, so it still knows which once the menu that calls it has gone. */
	const moveHere = (key: string) => (toRkey: string) => void moveToPage(key, toRkey);

	async function moveTileTo(key: string, toIndex: number) {
		if (!page) return;
		const name = nameOfKey(key);
		const total = page.tiles.length;
		if (await store.apply(moveTile(page.rkey, key, toIndex))) announce(`Moved ${name} to position ${toIndex + 1} of ${total}`);
	}

	async function renameTileTo(key: string, label: string | undefined) {
		if (!page) return;
		const before = nameOfKey(key);
		// The tile's own name, typed back in, is a reset: the tab follows the author's name again.
		const own = itemOf(key)?.preview?.name;
		const next = label !== undefined && label.trim() === own ? undefined : label;
		if (!(await store.apply(renameTile(page.rkey, key, next)))) return;
		announce(next === undefined ? `${before} has its own name again` : `Renamed ${before} to ${next}`);
	}

	function onTileRenamed(key: string, name: string | undefined) {
		tileRenaming = null;
		if (name !== undefined) void renameTileTo(key, name);
	}

	async function setTileEmojiTo(key: string, emoji: string | undefined) {
		if (!page) return;
		const name = nameOfKey(key);
		if (!(await store.apply(setTileEmoji(page.rkey, key, emoji)))) return;
		announce(emoji ? `${name} now shows ${emoji}` : `Removed the emoji from ${name}`);
	}

	async function moveToPage(key: string, toRkey: string) {
		const from = page;
		const to = pages.find((p) => p.rkey === toRkey);
		if (!from || !to) return;
		const name = nameOfKey(key);
		if (await store.apply(moveTileToPage(from.rkey, key, toRkey))) announce(`Moved ${name} to ${to.name}`);
	}

	async function movePageTo(rkey: string, toIndex: number) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target) return;
		const total = pages.length;
		// The page in view stays in view, wherever it now sits.
		if (page) pageRkey = page.rkey;
		if (await store.apply(movePage(rkey, toIndex))) announce(`Moved page ${target.name} to position ${toIndex + 1} of ${total}`);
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
			onRename={editable ? renamePageTo : undefined}
			onDelete={editable ? removePage : undefined}
			onEmoji={editable ? setEmoji : undefined}
			onMovePage={editable ? movePageTo : undefined}
			bind:renaming
		/>
	{/if}

	<div class="main">
		{#if !compact && controller && page}
			<TabStrip
				{controller}
				pageName={page.name}
				{editable}
				bind:renaming={tileRenaming}
				onMove={editable ? moveTileTo : undefined}
				onMenu={editable ? openTileMenu : undefined}
				onRenamed={editable ? onTileRenamed : undefined}
			/>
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
					keep={entryKeys}
				/>
				{#if !editable && items.length === 0}
					<p class="empty">Nothing on this page yet.</p>
				{/if}
			{/if}
		</div>

		{#if compact && controller}
			<DotsBar
				{controller}
				{editable}
				renaming={tileRenaming}
				onMenu={editable ? openTileMenu : undefined}
				onRenamed={editable ? onTileRenamed : undefined}
			/>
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
			onRename={editable ? renamePageTo : undefined}
			onDelete={editable ? removePage : undefined}
			onEmoji={editable ? setEmoji : undefined}
			onMovePage={editable ? movePageTo : undefined}
			bind:renaming
		/>
	{/if}
</div>

<ConfirmDialog
	bind:this={confirmRemove}
	title={removeTileTitle(removing ? (controller?.nameOf(removing) ?? removing.name) : 'this tile', page?.name ?? 'this page')}
	body="The tile stays published by its author."
	confirmLabel="Remove"
	danger
/>

{#if tileMenu && tileMenuItems.length}
	{@const anchor = tileMenu}
	<ContextMenu
		items={tileMenuItems}
		label="{nameOfKey(anchor.key)} tile"
		x={anchor.x}
		y={anchor.y}
		onClose={closeTileMenu}
	/>
{/if}

{#if moving && page && itemOf(moving.key)}
	{@const anchor = moving}
	{@const from = page.rkey}
	<MovePageMenu
		name={nameOfKey(anchor.key)}
		uri={itemOf(anchor.key)!.uri}
		{from}
		{pages}
		x={anchor.x}
		y={anchor.y}
		onMove={moveHere(anchor.key)}
		onClose={closeMoving}
	/>
{/if}

{#if tilePicking && itemOf(tilePicking.key)}
	{@const anchor = tilePicking}
	<EmojiPicker
		value={entryOf(anchor.key)?.emoji}
		target={nameOfKey(anchor.key)}
		x={anchor.x}
		y={anchor.y}
		onPick={(emoji) => void setTileEmojiTo(anchor.key, emoji)}
		onClose={closePicker}
	/>
{/if}

<ConfirmDialog
	bind:this={confirmDelete}
	title={deletePageTitle(deleting?.name ?? 'this page', deleting?.tiles ?? 0)}
	body={deleting?.tiles ? 'The tiles stay published; only this page and its list go.' : undefined}
	confirmLabel="Delete page"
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
