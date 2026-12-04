<script lang="ts">
	import Announcer from './Announcer.svelte';
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import LinkSimple from 'phosphor-svelte/lib/LinkSimple';
	import MagnifyingGlass from 'phosphor-svelte/lib/MagnifyingGlass';
	import UploadSimple from 'phosphor-svelte/lib/UploadSimple';
	import X from 'phosphor-svelte/lib/X';
	import type { Catalogue } from '#lib/directory/catalogue.svelte.js';
	import type { DirectoryTile, SortKey } from '#lib/directory/types.js';
	import type { Page } from '#lib/gallery/model.js';
	import { MAX_TILES } from '#lib/gallery/schema.js';
	import type { RepoWriter } from '#lib/at/repo.js';
	import AddFromLinkForm from './AddFromLinkForm.svelte';
	import DirectoryCard from './DirectoryCard.svelte';
	import TilePreviewPane from './TilePreviewPane.svelte';
	import UploadTileForm from './UploadTileForm.svelte';

	interface Props {
		catalogue: Catalogue;
		signedIn: boolean;
		/** The gallery's pages, to say where a tile already is (empty when signed out). */
		pages: Page[];
		/** The page new tiles go on. */
		currentPage?: Page;
		canAdd: boolean;
		/** Adds the tile to the current page; resolves false if it was refused or didn't save. */
		onAdd: (tile: DirectoryTile, open: boolean) => Promise<boolean>;
		onGoTo: (tile: DirectoryTile) => void;
		/** Where uploaded tiles are published, when signed in with a session that can write. */
		publisher?: { repo: RepoWriter; handle: string };
		/** An upload was published: add it to the gallery, or go to it if it's there already. */
		onPublished?: (tile: DirectoryTile) => Promise<boolean> | boolean;
		onClose: () => void;
	}
	let { catalogue, signedIn, pages, currentPage, canAdd, onAdd, onGoTo, publisher, onPublished, onClose }: Props = $props();

	const CHIP_COUNT = 12;
	const id = $props.id();

	let dialog: HTMLDialogElement;
	let search = $state<HTMLInputElement>();
	let text = $state('');
	let category = $state<string | undefined>(undefined);
	let author = $state<{ did: string; label: string } | undefined>(undefined);
	let sort = $state<SortKey>('newest');
	let previewing = $state<DirectoryTile | null>(null);
	let linking = $state(false);
	let linkButton = $state<HTMLButtonElement>();
	let uploading = $state(false);
	let uploadButton = $state<HTMLButtonElement>();
	const adding = new SvelteSet<string>();
	const justAdded = new SvelteSet<string>();

	const results = $derived(catalogue.query({ text, category, author: author?.did, sort }));
	const categories = $derived(catalogue.categories().slice(0, CHIP_COUNT));
	const loading = $derived(catalogue.source === 'none' && !catalogue.error);
	const filtered = $derived(text.trim() !== '' || category !== undefined || author !== undefined);
	const sourceNote = $derived(
		catalogue.source === 'appmosphere'
			? 'Directory from appmosphe.re'
			: catalogue.source === 'relay'
				? 'Directory from the AT network (search limited)'
				: catalogue.source === 'cache'
					? 'Directory saved on this device'
					: ''
	);
	const pagesOn = (uri: string) => pages.filter((p) => p.tiles.some((t) => t.uri === uri)).map((p) => p.name);
	// A page holds at most MAX_TILES: past that, adding would only be refused.
	const full = $derived(!!currentPage && currentPage.tiles.length >= MAX_TILES);
	const canAddHere = $derived(canAdd && !full);
	const onCurrentPage = (uri: string) => currentPage?.tiles.some((t) => t.uri === uri) ?? false;
	const canUpload = $derived(!!publisher && canAddHere);

	onMount(() => {
		dialog.showModal();
		// A keyboard and pointer: go straight to search. Touch: don't raise the keyboard uninvited.
		if (matchMedia('(pointer: fine)').matches) search?.focus();
		else dialog.focus();
	});

	async function add(tile: DirectoryTile, open: boolean) {
		if (adding.has(tile.uri)) return;
		adding.add(tile.uri);
		try {
			if (await onAdd(tile, open)) {
				justAdded.add(tile.uri);
				if (open) previewing = null;
			}
		} finally {
			adding.delete(tile.uri);
		}
	}

	function goTo(tile: DirectoryTile) {
		previewing = null;
		onGoTo(tile);
	}

	function filterAuthor(did: string, handle: string | undefined) {
		author = { did, label: handle ? `@${handle}` : did };
	}
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="{id}-title" tabindex="-1" onclose={onClose}>
	<header class="top">
		<h2 id="{id}-title">{signedIn ? 'Add tiles' : 'Browse tiles'}</h2>
		<div class="more">
			<button type="button" class="btn secondary small" bind:this={uploadButton} disabled={!canUpload} aria-describedby={canUpload ? undefined : `${id}-upload-why`} onclick={() => (uploading = true)}><UploadSimple size={18} aria-hidden="true" /> Upload .tile</button>
			{#if !canUpload}<span id="{id}-upload-why" class="why">{!publisher ? 'Sign in to upload' : full ? 'This page is full' : 'Can’t add tiles right now'}</span>{/if}
			<button type="button" class="btn secondary small" bind:this={linkButton} onclick={() => (linking = true)}><LinkSimple size={18} aria-hidden="true" /> Add from link</button>
		</div>
		<button type="button" class="btn quiet close" aria-label="Close" onclick={() => dialog.close()}><X size={22} aria-hidden="true" /></button>
	</header>

	{#if !signedIn}
		<p class="signin"><a href="/">Sign in to add tiles</a> to a gallery of your own.</p>
	{:else if canAdd && full && currentPage}
		<p class="signin" role="status">{currentPage.name} holds the most a page can: {MAX_TILES} tiles. Go to another page to add more.</p>
	{/if}

	<div class="controls">
		<label class="search">
			<MagnifyingGlass size={18} aria-hidden="true" />
			<input bind:this={search} bind:value={text} type="search" aria-label="Search tiles" placeholder="Search tiles" autocomplete="off" spellcheck="false" />
		</label>
		<div class="sort">
			<label for="{id}-sort">Sort</label>
			<select id="{id}-sort" bind:value={sort}>
				<option value="newest">Newest</option>
				<option value="liked">Most liked</option>
			</select>
		</div>
	</div>

	{#if categories.length > 0}
		<div class="chips" role="group" aria-label="Categories">
			<button type="button" class="chip" aria-pressed={category === undefined} onclick={() => (category = undefined)}>All</button>
			{#each categories as c (c.name)}
				<button type="button" class="chip" aria-pressed={category === c.name} onclick={() => (category = category === c.name ? undefined : c.name)}>{c.name}</button>
			{/each}
		</div>
	{/if}

	{#if author}
		<div class="filter">
			<span>By {author.label}</span>
			<button type="button" class="btn quiet small" aria-label="Clear author filter" onclick={() => (author = undefined)}><X size={16} aria-hidden="true" /></button>
		</div>
	{/if}

	<div class="results">
		{#if loading}
			<p class="empty"><span class="spinner" aria-hidden="true"></span> Loading the directory…</p>
		{:else if catalogue.error && catalogue.tiles.length === 0}
			<p class="empty" role="alert">{catalogue.error}</p>
		{:else if results.length === 0}
			<p class="empty">
				{#if text.trim()}No tiles match “{text.trim()}”.{:else if filtered}No tiles match these filters.{:else}No tiles yet.{/if}
			</p>
		{:else}
			<p class="visually-hidden" aria-live="polite">{results.length} {results.length === 1 ? 'tile' : 'tiles'}</p>
			<ul class="grid">
				{#each results as tile (tile.uri)}
					<li>
						<DirectoryCard
							{tile}
							pagesOn={pagesOn(tile.uri)}
							onCurrentPage={onCurrentPage(tile.uri)}
							justAdded={justAdded.has(tile.uri)}
							adding={adding.has(tile.uri)}
							canAdd={canAddHere}
							onPreview={() => (previewing = tile)}
							onAdd={(open) => add(tile, open)}
							onGoTo={() => goTo(tile)}
							onAuthor={filterAuthor}
						/>
					</li>
				{/each}
			</ul>
		{/if}
		{#if sourceNote}<p class="source">{sourceNote}</p>{/if}
	</div>

	{#if uploading && publisher}
		<UploadTileForm
			repo={publisher.repo}
			handle={publisher.handle}
			onPublished={(tile) => {
				catalogue.know(tile);
				return onPublished?.(tile) ?? false;
			}}
			onClose={() => {
				uploading = false;
				uploadButton?.focus();
			}}
		/>
	{/if}

	{#if linking}
		<AddFromLinkForm
			{catalogue}
			canAdd={canAddHere}
			{pagesOn}
			{onCurrentPage}
			adding={(uri) => adding.has(uri)}
			justAdded={(uri) => justAdded.has(uri)}
			onAdd={(tile, open) => add(tile, open)}
			onGoTo={goTo}
			onPreview={(tile) => (previewing = tile)}
			onAuthor={(did, handle) => {
				linking = false;
				filterAuthor(did, handle);
			}}
			onClose={() => {
				linking = false;
				linkButton?.focus();
			}}
		/>
	{/if}

	{#if previewing}
		{@const tile = previewing}
		{#key tile.uri}
			<TilePreviewPane
				{tile}
				canAdd={canAddHere}
				onCurrentPage={onCurrentPage(tile.uri)}
				adding={adding.has(tile.uri)}
				onAdd={(open) => add(tile, open)}
				onGoTo={() => goTo(tile)}
				onClose={() => (previewing = null)}
			/>
		{/key}
	{/if}
	<Announcer scoped />
</dialog>

<style>
	.sheet {
		display: flex;
		flex-direction: column;
		width: 100vw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
		border: 0;
		background: var(--paper);
		overflow: hidden;
		animation: sheet-in var(--dur-settle) var(--ease-settle);
	}
	.sheet:not([open]) {
		display: none;
	}
	.sheet:focus {
		outline: none;
	}
	@keyframes sheet-in {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	.top {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
		padding: calc(var(--safe-top) + var(--space-3)) var(--space-4) var(--space-3) var(--space-5);
	}
	h2 {
		margin: 0;
		margin-right: auto;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 700;
		font-size: 1.6rem;
		letter-spacing: -0.01em;
	}
	.more {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.why {
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.close {
		width: var(--target);
		padding: 0;
	}
	.signin {
		margin: 0 var(--space-5) var(--space-3);
		color: var(--muted);
	}
	.signin a {
		color: var(--accent);
		font-weight: 600;
	}
	.controls {
		display: flex;
		gap: var(--space-3);
		padding: 0 var(--space-5) var(--space-3);
	}
	.search {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		color: var(--muted);
	}
	.search:focus-within {
		border-color: var(--accent);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: none;
		outline: none;
		color: var(--ink);
	}
	.sort {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--muted);
		font-size: 0.9rem;
	}
	select {
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		color: var(--ink);
	}
	.chips {
		display: flex;
		gap: var(--space-2);
		padding: 0 var(--space-5) var(--space-3);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chip {
		flex: none;
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-pill);
		background: transparent;
		font-size: 0.9rem;
		font-weight: 600;
		text-transform: capitalize;
	}
	.chip[aria-pressed='true'] {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--paper);
	}
	.filter {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin: 0 var(--space-5) var(--space-3);
		font-weight: 600;
	}
	.results {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--space-2) var(--space-5) var(--space-6);
		border-top: 1px solid var(--line);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: var(--space-4);
		margin: var(--space-3) 0 0;
		padding: 0;
		list-style: none;
	}
	.empty {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		margin: var(--space-7) 0;
		color: var(--muted);
		text-align: center;
	}
	.source {
		margin: var(--space-5) 0 0;
		font-size: 0.8125rem;
		color: var(--muted);
		text-align: center;
	}
	.spinner {
		width: 18px;
		height: 18px;
		border: 2.5px solid color-mix(in srgb, var(--ink) 15%, transparent);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: spin 0.9s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	@media (max-width: 640px) {
		.top {
			padding-left: var(--space-4);
		}
		.more {
			order: 3;
			width: 100%;
		}
		.controls,
		.chips,
		.results {
			padding-left: var(--space-4);
			padding-right: var(--space-4);
		}
		.signin,
		.filter {
			margin-left: var(--space-4);
		}
		.grid {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet {
			animation-duration: 1ms;
		}
	}
</style>
