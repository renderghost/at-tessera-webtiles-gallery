<script lang="ts">
	import Check from 'phosphor-svelte/lib/Check';
	import Heart from 'phosphor-svelte/lib/Heart';
	import Play from 'phosphor-svelte/lib/Play';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import { pickPreview, safeColour } from '#lib/tiles/preview.js';
	import { graphemes } from '#lib/util/graphemes.js';

	interface Props {
		tile: DirectoryTile;
		/** Names of the gallery pages this tile is already on. */
		pagesOn: string[];
		/** On the page tiles are being added to: offers "Go to it" instead of Add. */
		onCurrentPage: boolean;
		/** Added from this sheet just now: shows the tick. */
		justAdded: boolean;
		adding: boolean;
		canAdd: boolean;
		onPreview: () => void;
		onAdd: (open: boolean) => void;
		onGoTo: () => void;
		onAuthor: (did: string, handle: string | undefined) => void;
	}
	let { tile, pagesOn, onCurrentPage, justAdded, adding, canAdd, onPreview, onAdd, onGoTo, onAuthor }: Props = $props();

	const id = $props.id();
	const MEDIA_ASPECT = 4 / 3;
	const preview = $derived(pickPreview(tile, MEDIA_ASPECT));
	const background = $derived(safeColour(tile.backgroundColor) ?? safeColour(tile.themeColor));
	const glyph = $derived((graphemes(tile.name.trim())[0] ?? '◇').toLocaleUpperCase());
	const handle = $derived(tile.author?.handle ?? tile.handle);
	const avatar = $derived(tile.author?.avatar?.startsWith('https://') ? tile.author.avatar : undefined);
	let failed = $state(false);
</script>

<article class="card" aria-labelledby="{id}-name">
	<button type="button" class="media" class:plain={!background} style:background onclick={onPreview}>
		{#if preview.kind === 'screenshot' && !failed}
			<img class="shot" src={preview.url} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror={() => (failed = true)} />
		{:else if preview.kind === 'icon' && !failed}
			<img class="icon" src={preview.url} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror={() => (failed = true)} />
		{:else}
			<span class="glyph" aria-hidden="true">{glyph}</span>
		{/if}
		<span class="pill"><Play size={14} weight="fill" aria-hidden="true" /> Preview<span class="visually-hidden"> {tile.name}</span></span>
	</button>

	<div class="body">
		<h3 id="{id}-name">{tile.name}</h3>
		<div class="byline">
			{#if avatar}<img class="avatar" src={avatar} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}
			{#if handle}
				<button type="button" class="author" aria-label="Show tiles by @{handle}" onclick={() => onAuthor(tile.did, handle)}>@{handle}</button>
			{:else}
				<span class="author">Unknown author</span>
			{/if}
			<span class="likes"><Heart size={14} weight="fill" aria-hidden="true" />{tile.likeCount}<span class="visually-hidden"> {tile.likeCount === 1 ? 'like' : 'likes'}</span></span>
		</div>
		{#if tile.categories.length > 0}
			<p class="categories">{tile.categories.join(' · ')}</p>
		{/if}
		{#if pagesOn.length > 0}
			<p class="on">
				{#if justAdded}<Check size={14} weight="bold" aria-hidden="true" /> Added ·{' '}{/if}On {pagesOn.join(', ')}
			</p>
		{/if}
	</div>

	{#if canAdd}
		<div class="actions">
			{#if onCurrentPage}
				<button type="button" class="btn secondary small" onclick={onGoTo}>Go to it</button>
			{:else}
				<button type="button" class="btn secondary small" disabled={adding} onclick={() => onAdd(false)}>{adding ? 'Adding…' : 'Add'}</button>
				<button type="button" class="btn primary small" disabled={adding} onclick={() => onAdd(true)}>Add &amp; open</button>
			{/if}
		</div>
	{/if}
</article>

<style>
	.card {
		display: grid;
		grid-template-rows: auto 1fr auto;
		grid-template-areas: 'media' 'body' 'actions';
		height: 100%;
		overflow: hidden;
		border-radius: var(--radius-card);
		background: var(--surface-raised);
		box-shadow: var(--shadow);
		outline: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
		outline-offset: -1px;
	}
	.media {
		grid-area: media;
		position: relative;
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		padding: 0;
		border: 0;
		overflow: hidden;
	}
	.media.plain {
		background: color-mix(in srgb, var(--surface-sunken) 55%, var(--surface-raised));
	}
	.media:focus-visible {
		outline-offset: -3px;
	}
	.shot {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.icon {
		width: 34%;
		aspect-ratio: 1;
		object-fit: contain;
		border-radius: 22%;
	}
	.glyph {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 3rem;
		color: var(--muted);
	}
	.pill {
		position: absolute;
		right: var(--space-2);
		bottom: var(--space-2);
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 5px 10px 5px 8px;
		border-radius: var(--radius-pill);
		background: rgb(18 18 18 / 0.62);
		color: #fff;
		font-size: 0.8125rem;
		font-weight: 600;
		backdrop-filter: blur(6px);
		transition: background-color var(--dur-quick) ease;
	}
	.media:hover .pill {
		background: rgb(18 18 18 / 0.82);
	}
	.body {
		grid-area: body;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		padding: var(--space-3) var(--space-4) var(--space-4);
	}
	h3 {
		margin: 0;
		font-size: 1.05rem;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.byline {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		font-size: 0.875rem;
		color: var(--muted);
	}
	.avatar {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		object-fit: cover;
		flex: none;
	}
	.author {
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button.author:hover {
		color: var(--ink);
		text-decoration: underline;
	}
	.likes {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin-left: auto;
		flex: none;
		font-variant-numeric: tabular-nums;
	}
	.categories,
	.on {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.on {
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--success);
		font-weight: 600;
	}
	.actions {
		grid-area: actions;
		display: flex;
		gap: var(--space-2);
		padding: 0 var(--space-4) var(--space-4);
	}
	.actions .btn {
		flex: 1;
	}
	@media (max-width: 640px) {
		.card {
			grid-template-columns: 116px minmax(0, 1fr);
			grid-template-rows: 1fr auto;
			grid-template-areas: 'media body' 'media actions';
		}
		.media {
			aspect-ratio: auto;
			min-height: 100%;
		}
		.glyph {
			font-size: 2.25rem;
		}
		.pill {
			left: 50%;
			right: auto;
			transform: translateX(-50%);
		}
		.body {
			padding: var(--space-3) var(--space-3) var(--space-2);
		}
		.actions {
			padding: 0 var(--space-3) var(--space-3);
		}
	}
</style>
