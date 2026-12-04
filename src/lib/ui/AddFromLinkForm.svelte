<script lang="ts">
	import { onMount } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import { IdentityError, resolveActor } from '#lib/at/identity.js';
	import type { Catalogue } from '#lib/directory/catalogue.svelte.js';
	import { isTileLinkError, parseTileLink, type TileLink } from '#lib/directory/links.js';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import Announcer from './Announcer.svelte';
	import DirectoryCard from './DirectoryCard.svelte';

	/**
	 * Add from link (§5.5): paste an at:// link, an appmosphe.re address or @handle/name. It's read
	 * as you type, looked up in the directory and then in the author's own repo, and offered as a card.
	 */
	interface Props {
		catalogue: Catalogue;
		canAdd: boolean;
		pagesOn: (uri: string) => string[];
		onCurrentPage: (uri: string) => boolean;
		adding: (uri: string) => boolean;
		justAdded: (uri: string) => boolean;
		onAdd: (tile: DirectoryTile, open: boolean) => void;
		onGoTo: (tile: DirectoryTile) => void;
		onPreview: (tile: DirectoryTile) => void;
		onAuthor: (did: string, handle: string | undefined) => void;
		onClose: () => void;
	}
	let { catalogue, canAdd, pagesOn, onCurrentPage, adding, justAdded, onAdd, onGoTo, onPreview, onAuthor, onClose }: Props = $props();

	const COPY = {
		unrecognised: 'That doesn’t look like a tile link.',
		wrongCollection: 'That link isn’t a tile.',
		noAccount: 'We couldn’t find that account.',
		missing: 'That tile doesn’t exist.',
		offline: 'We couldn’t look that up. Check your connection and try again.'
	} as const;

	const id = $props.id();
	// How long typing must pause before a half-typed link is called wrong, and before a whole one is looked up.
	const SETTLE_MS = 500;
	const LOOKUP_MS = 250;

	let dialog: HTMLDialogElement;
	let input = $state<HTMLInputElement>();
	let text = $state('');
	type Result = { kind: 'idle' } | { kind: 'looking' } | { kind: 'found'; tile: DirectoryTile } | { kind: 'error'; message: string };
	let result = $state<Result>({ kind: 'idle' });
	let asked = 0;

	onMount(() => {
		dialog.showModal();
		input?.focus();
	});

	$effect(() => {
		const parsed = parseTileLink(text);
		const mine = ++asked;
		if (isTileLinkError(parsed)) {
			result = { kind: 'idle' };
			if (parsed.error === 'empty') return;
			const message = parsed.error === 'wrong-collection' ? COPY.wrongCollection : COPY.unrecognised;
			const t = setTimeout(() => mine === asked && (result = { kind: 'error', message }), SETTLE_MS);
			return () => clearTimeout(t);
		}
		result = { kind: 'looking' };
		const t = setTimeout(() => void lookUp(parsed, mine), LOOKUP_MS);
		return () => clearTimeout(t);
	});

	async function lookUp(link: TileLink, mine: number) {
		let next: Result;
		try {
			const actor = await resolveActor(link.actor);
			const tile = await catalogue.get(actor.did, link.rkey);
			next = tile ? { kind: 'found', tile } : { kind: 'error', message: COPY.missing };
			// Known from now on, so the gallery can name it once it's added.
			if (tile) catalogue.know(tile);
		} catch (err) {
			next = { kind: 'error', message: err instanceof IdentityError && err.kind !== 'network' ? COPY.noAccount : COPY.offline };
		}
		if (mine === asked) result = next;
	}
</script>

<dialog bind:this={dialog} class="form-sheet" aria-labelledby="{id}-title" onclose={onClose}>
	<header>
		<h2 id="{id}-title">Add from link</h2>
		<button type="button" class="btn quiet close" aria-label="Close" onclick={() => dialog.close()}><X size={22} aria-hidden="true" /></button>
	</header>
	<form onsubmit={(e) => e.preventDefault()}>
		<label for="{id}-link">Paste a tile link</label>
		<input
			bind:this={input}
			bind:value={text}
			id="{id}-link"
			type="text"
			inputmode="url"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			aria-describedby="{id}-hint {id}-status"
			aria-invalid={result.kind === 'error' ? 'true' : undefined}
			placeholder="at://…, appmosphe.re/@…/…, or @handle/name"
		/>
		<p class="hint" id="{id}-hint">An <code>at://</code> link, an appmosphe.re address, or <code>@handle/name</code>.</p>
	</form>

	<div class="result" id="{id}-status">
		{#if result.kind === 'looking'}
			<p class="looking"><span class="spinner" aria-hidden="true"></span> Looking it up…</p>
		{:else if result.kind === 'error'}
			<p class="error" role="alert">{result.message}</p>
		{:else if result.kind === 'found'}
			{@const tile = result.tile}
			<DirectoryCard
				{tile}
				pagesOn={pagesOn(tile.uri)}
				onCurrentPage={onCurrentPage(tile.uri)}
				justAdded={justAdded(tile.uri)}
				adding={adding(tile.uri)}
				{canAdd}
				onPreview={() => onPreview(tile)}
				onAdd={(open) => onAdd(tile, open)}
				onGoTo={() => onGoTo(tile)}
				{onAuthor}
			/>
		{/if}
	</div>
	<Announcer scoped />
</dialog>

<style>
	form {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-5) var(--space-5) var(--space-3);
	}
	label {
		font-weight: 600;
	}
	input {
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		color: var(--ink);
		font: inherit;
		font-family: var(--font-mono);
		font-size: 0.9rem;
	}
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	code {
		font-family: var(--font-mono);
		font-size: 0.95em;
	}
	.result {
		display: grid;
		gap: var(--space-3);
		min-height: 64px;
		padding: 0 var(--space-5) var(--space-5);
	}
	.looking {
		margin: 0;
		color: var(--muted);
	}
</style>
