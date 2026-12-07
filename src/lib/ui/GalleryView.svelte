<script lang="ts" module>
	/** A tile to glide to once the gallery is in view (after the directory closes). */
	export interface Reveal {
		page: string;
		key: string;
		/** Its author just published a new version: run that, not the copy already loaded. */
		reload?: boolean;
	}

	/** The view the current tile can be switched to (issue #5), for the header's toggle. */
	export interface ViewChoice {
		/** It runs at its declared size, not the card's. */
		actual: boolean;
		toggle: () => void;
	}
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { newTid } from '#lib/at/ids.js';
	import { catalogueSettled, sharedCatalogue } from '#lib/directory/shared.js';
	import { homePage } from '#lib/gallery/model.js';
	import ArrowBendUpRight from 'phosphor-svelte/lib/ArrowBendUpRight';
	import ArrowLeft from 'phosphor-svelte/lib/ArrowLeft';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import ArrowCounterClockwise from 'phosphor-svelte/lib/ArrowCounterClockwise';
	import CornersIn from 'phosphor-svelte/lib/CornersIn';
	import CornersOut from 'phosphor-svelte/lib/CornersOut';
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
		setTileEmoji,
		setTileView
	} from '#lib/gallery/ops.js';
	import type { TileEntry } from '#lib/gallery/model.js';
	import type { GalleryOp } from '#lib/gallery/ops.js';
	import { MAX_TILES, type TileView } from '#lib/gallery/schema.js';
	import type { GalleryStore } from '#lib/gallery/store.svelte.js';
	import { hasDeclaredSize } from '#lib/tiles/sizing.js';
	import type { StageController, StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import { announce } from '#lib/util/announce.svelte.js';
	import { deletePageTitle, removeTileTitle } from '#lib/util/copy.js';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
	import DotsBar from './DotsBar.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import MovePageMenu from './MovePageMenu.svelte';
	import OrganiseSheet from './OrganiseSheet.svelte';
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
		/** Told whether the current tile's view can be switched, and how, whenever that changes. */
		onViewChoice?: (choice: ViewChoice | null) => void;
		/** Glide to this tile, then call onRevealed. */
		reveal?: Reveal | null;
		onRevealed?: () => void;
		/** Edit mode: handles, name fields and remove buttons on the tabs and the side rail. */
		editing?: boolean;
		/** The Organise sheet is open. */
		organising?: boolean;
	}
	let {
		store,
		editable,
		initialPage,
		onOpenDirectory,
		rememberAs,
		onPageChange,
		onViewChoice,
		reveal = null,
		onRevealed,
		editing = false,
		organising = $bindable(false)
	}: Props = $props();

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
	/** Views chosen here and not saved: a visitor's, or an owner's who can't save just now. */
	const ownViews = $state<Record<string, TileView>>({});
	const items = $derived<StageItem[]>(
		(page?.tiles ?? []).map((t) => {
			const known = catalogue.byUri(t.uri);
			return {
				key: t.id,
				uri: t.uri,
				name: t.label ?? known?.name ?? '',
				emoji: t.emoji,
				preview: known ?? null,
				sizing: known?.sizing,
				view: ownViews[t.id] ?? t.view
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

	// The Organise sheet lists every page's tiles: look those names up too.
	$effect(() => {
		if (!organising) return;
		const uris = pages.flatMap((p) => p.tiles.map((t) => t.uri));
		void catalogueSettled().then(() => {
			for (const uri of uris) void catalogue.ensure(uri);
		});
	});

	$effect(() => {
		const rkey = page?.rkey;
		untrack(() => onPageChange?.(rkey));
	});

	/** Only a tile that declares a size has one to show it at. Fit shows as Actual size until it's built. */
	const viewChoice = $derived.by<ViewChoice | null>(() => {
		const item = controller?.current;
		if (!item || !hasDeclaredSize(item.sizing ?? controller?.sizings[item.uri])) return null;
		const actual = item.view === 'actual' || item.view === 'fit';
		return { actual, toggle: () => void setView(item.key, actual ? 'fill' : 'actual') };
	});
	$effect(() => {
		const choice = viewChoice;
		untrack(() => onViewChoice?.(choice));
	});
	$effect(() => () => onViewChoice?.(null));

	/** The owner's choice is saved with the page; anyone else's lasts until they leave. */
	async function setView(key: string, view: TileView) {
		const name = nameOfKey(key);
		const message = view === 'actual' ? `${name} now shows at its actual size` : `${name} now fills the card`;
		if (editable && page) {
			delete ownViews[key];
			await applyAndSay(setTileView(page.rkey, key, view), message);
			return;
		}
		ownViews[key] = view;
		announce(message);
	}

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
			if (target.reload) stage.reload(stage.items[index].uri);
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
	let inFront: string | undefined;
	function onIndexChange(index: number, item: StageItem | undefined) {
		remember(item?.key);
		// The same tile at a new position was moved, and the move says so itself.
		const same = item?.key === inFront && item !== undefined;
		inFront = item?.key;
		if (!announcedOnce) {
			announcedOnce = true;
			return;
		}
		if (same) return;
		const total = items.length;
		announce(item && controller ? `${controller.nameOf(item)}, ${index + 1} of ${total}` : 'Add tiles');
	}

	let renaming = $state<string | null>(null);

	/**
	 * Applies an edit and says so as soon as it shows, not when the save comes back: keyboard moves
	 * come faster than saves, and the last thing said should be the last thing done. `onShown` runs
	 * at the same moment. An edit that's refused, or changes nothing, says nothing.
	 */
	async function applyAndSay(op: GalleryOp, message: string, onShown?: () => void): Promise<boolean> {
		const before = store.gallery;
		const saving = store.apply(op);
		const shown = store.gallery !== before;
		if (shown) {
			onShown?.();
			announce(message);
		}
		const ok = await saving;
		// The very first write waits for a yes before it shows.
		if (!shown && ok && store.gallery !== before) {
			onShown?.();
			announce(message);
		}
		return ok;
	}

	async function newPage() {
		const now = new Date().toISOString();
		const rkey = newTid();
		const ok = await store.apply(addPage({ rkey, name: 'New page', tiles: [], createdAt: now, updatedAt: now }, pageIndex + 1));
		if (!ok) return;
		showPage(rkey, 1);
		renaming = rkey;
	}

	async function renamePageTo(rkey: string, name: string) {
		await applyAndSay(renamePage(rkey, name), `Renamed page to ${name}`);
	}

	async function setEmoji(rkey: string, emoji: string | undefined) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target) return;
		await applyAndSay(setPageEmoji(rkey, emoji), emoji ? `${target.name} now shows ${emoji}` : `Removed the emoji from ${target.name}`);
	}

	let deleting = $state<{ name: string; tiles: number } | null>(null);
	let confirmDelete = $state<ConfirmDialog>();

	async function removePage(rkey: string): Promise<boolean> {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target || !confirmDelete) return false;
		deleting = { name: target.name, tiles: target.tiles.length };
		const ok = await confirmDelete.open();
		deleting = null;
		if (!ok) return false;
		const index = pages.indexOf(target);
		const wasCurrent = target === page;
		const lastOne = pages.length === 1;
		const now = new Date().toISOString();
		const home = lastOne ? homePage(newTid(), now) : undefined;
		// Where to land when the page in view goes: the next page, else the one before, else the new Home.
		const landing = home?.rkey ?? (pages[index + 1] ?? pages[index - 1])?.rkey;
		return applyAndSay(deletePage(rkey, home), `Deleted page ${target.name}`, () => {
			if (wasCurrent && landing) pageRkey = landing;
		});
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
	const entryOf = (key: string | undefined, rkey = page?.rkey) =>
		key ? pages.find((p) => p.rkey === rkey)?.tiles.find((t) => t.id === key) : undefined;
	/** A tile's name as shown: its label, else its own name, on any page. */
	const tileName = (entry: TileEntry) =>
		entry.label || catalogue.byUri(entry.uri)?.name || controller?.titles[entry.uri] || 'Untitled tile';
	const nameOfKey = (key: string, rkey = page?.rkey) => {
		const entry = entryOf(key, rkey);
		return entry ? tileName(entry) : 'this tile';
	};

	const tileMenuItems = $derived.by<MenuItem[]>(() => {
		// Captured now: the menu closes before an item's action runs.
		const anchor = tileMenu;
		const item = itemOf(anchor?.key);
		if (!anchor || !item) return [];
		const entry = entryOf(item.key);
		// Moves without dragging (WCAG 2.5.7). Focus is back on the opener when one runs; keepFocus keeps it there.
		const at = page ? page.tiles.findIndex((t) => t.id === item.key) : -1;
		const last = (page?.tiles.length ?? 0) - 1;
		const moves: MenuItem[] =
			at >= 0 && last > 0
				? [
						{ label: 'Move left', icon: ArrowLeft, disabled: at === 0, note: at === 0 ? 'Already first' : undefined, action: () => void keepFocus(() => moveTileTo(item.key, at - 1)) },
						{ label: 'Move right', icon: ArrowRight, disabled: at === last, note: at === last ? 'Already last' : undefined, action: () => void keepFocus(() => moveTileTo(item.key, at + 1)) }
					]
				: [];
		return [
			{ label: 'Rename', icon: PencilSimple, action: () => (tileRenaming = item.key) },
			...(entry?.label ? [{ label: 'Reset name', icon: ArrowCounterClockwise, action: () => void renameTileTo(item.key, undefined) }] : []),
			{ label: 'Emoji', icon: Smiley, action: () => (tilePicking = belowOrAbove(anchor)) },
			...moves,
			...(pages.length > 1 ? [{ label: 'Move to page…', icon: ArrowBendUpRight, action: () => (moving = anchor) }] : []),
			...viewItems(item),
			{ label: 'Remove from page', icon: Trash, danger: true, action: () => void removeEntry(page!.rkey, item.key) }
		];
	});

	/** Fill the card, or Actual size: for a tile that declares a size. */
	function viewItems(item: StageItem): MenuItem[] {
		if (!hasDeclaredSize(item.sizing ?? controller?.sizings[item.uri])) return [];
		const actual = item.view === 'actual' || item.view === 'fit';
		return actual
			? [{ label: 'Fill the card', icon: CornersIn, action: () => void setView(item.key, 'fill') }]
			: [{ label: 'Actual size', icon: CornersOut, action: () => void setView(item.key, 'actual') }];
	}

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
	const moveHere = (from: string, key: string) => (toRkey: string) => void moveToPage(from, key, toRkey);

	// Each tile edit names its page: the tab strip's is the page in view, the Organise sheet's any page.
	async function moveTileTo(key: string, toIndex: number, rkey = page?.rkey) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target) return;
		const name = nameOfKey(key, target.rkey);
		const total = target.tiles.length;
		await applyAndSay(moveTile(target.rkey, key, toIndex), `Moved ${name} to position ${toIndex + 1} of ${total}`);
	}

	async function renameTileTo(key: string, label: string | undefined, rkey = page?.rkey) {
		const entry = entryOf(key, rkey);
		if (!entry || !rkey) return;
		const before = tileName(entry);
		// The tile's own name, typed back in, is a reset: the tab follows the author's name again.
		const own = catalogue.byUri(entry.uri)?.name;
		const next = label !== undefined && label.trim() === own ? undefined : label;
		await applyAndSay(renameTile(rkey, key, next), next === undefined ? `${before} has its own name again` : `Renamed ${before} to ${next}`);
	}

	function onTileRenamed(key: string, name: string | undefined) {
		tileRenaming = null;
		if (name !== undefined) void renameTileTo(key, name);
	}

	async function setTileEmojiTo(key: string, emoji: string | undefined, rkey = page?.rkey) {
		if (!rkey) return;
		const name = nameOfKey(key, rkey);
		await applyAndSay(setTileEmoji(rkey, key, emoji), emoji ? `${name} now shows ${emoji}` : `Removed the emoji from ${name}`);
	}

	async function moveToPage(fromRkey: string, key: string, toRkey: string) {
		const to = pages.find((p) => p.rkey === toRkey);
		if (!to) return;
		const name = nameOfKey(key, fromRkey);
		// Refused, not half-done: the tile stays where it was.
		if (to.tiles.length >= MAX_TILES) return announce(`${to.name} is full: ${name} stays where it is`);
		await applyAndSay(moveTileToPage(fromRkey, key, toRkey), `Moved ${name} to ${to.name}`);
	}

	async function movePageTo(rkey: string, toIndex: number) {
		const target = pages.find((p) => p.rkey === rkey);
		if (!target) return;
		const total = pages.length;
		// The page in view stays in view, wherever it now sits.
		if (page) pageRkey = page.rkey;
		await applyAndSay(movePage(rkey, toIndex), `Moved page ${target.name} to position ${toIndex + 1} of ${total}`);
	}

	/** Runs a keyboard move, then puts focus back: a moved tab or row is re-inserted, which drops it. */
	async function keepFocus(run: () => unknown) {
		const el = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		void run();
		await tick();
		if (el?.isConnected && document.activeElement !== el) el.focus();
	}

	// ⌥←/→ and ⌥↑/↓ (§5.4): the tile in front of you, and the page you're on, one place at a time.
	function reorderCurrent(step: 1 | -1) {
		const key = controller?.current?.key;
		if (!page || !key) return;
		const from = page.tiles.findIndex((t) => t.id === key);
		if (from < 0) return;
		const to = from + step;
		if (to < 0 || to >= page.tiles.length) {
			announce(`${nameOfKey(key)} is already ${step < 0 ? 'first' : 'last'}`);
			return;
		}
		void keepFocus(() => moveTileTo(key, to));
	}

	function reorderPage(step: 1 | -1) {
		if (!page) return;
		const to = pageIndex + step;
		if (to < 0 || to >= pages.length) {
			announce(`${page.name} is already the ${step < 0 ? 'first' : 'last'} page`);
			return;
		}
		const rkey = page.rkey;
		void keepFocus(() => movePageTo(rkey, to));
	}

	let removing = $state<{ tile: string; page: string } | null>(null);
	let confirmRemove = $state<ConfirmDialog>();

	/** Asks, then takes the tile off its page. True once it has gone. */
	async function removeEntry(rkey: string, key: string): Promise<boolean> {
		const target = pages.find((p) => p.rkey === rkey);
		const entry = target?.tiles.find((t) => t.id === key);
		if (!target || !entry || !confirmRemove) return false;
		const name = tileName(entry);
		removing = { tile: name, page: target.name };
		const ok = await confirmRemove.open();
		removing = null;
		if (!ok) return false;
		return applyAndSay(removeTile(target.rkey, key), `Removed ${name} from ${target.name}`);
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
			editing={editable && editing}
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
				editing={editable && editing}
				onRemove={editable ? (key: string) => void removeEntry(page!.rkey, key) : undefined}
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
					onRemove={editable ? (item: StageItem) => void removeEntry(page!.rkey, item.key) : undefined}
					onReorder={editable ? reorderCurrent : undefined}
					onPageReorder={editable ? reorderPage : undefined}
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

{#if organising && editable}
	<OrganiseSheet
		{pages}
		nameOf={tileName}
		iconOf={(entry) => catalogue.byUri(entry.uri)?.iconUrl}
		onMovePage={(rkey, to) => void movePageTo(rkey, to)}
		onRenamePage={(rkey, name) => void renamePageTo(rkey, name)}
		onPageEmoji={(rkey, emoji) => void setEmoji(rkey, emoji)}
		onDeletePage={removePage}
		onMoveTile={(rkey, key, to) => void moveTileTo(key, to, rkey)}
		onMoveTileToPage={(from, key, to) => void moveToPage(from, key, to)}
		onRenameTile={(rkey, key, label) => void renameTileTo(key, label, rkey)}
		onTileEmoji={(rkey, key, emoji) => void setTileEmojiTo(key, emoji, rkey)}
		onRemoveTile={removeEntry}
		onClose={() => (organising = false)}
	/>
{/if}

<ConfirmDialog
	bind:this={confirmRemove}
	title={removeTileTitle(removing?.tile ?? 'this tile', removing?.page ?? page?.name ?? 'this page')}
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
		onMove={moveHere(from, anchor.key)}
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
