<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { newTid } from '#lib/at/ids.js';
	import { session } from '#lib/at/session.svelte.js';
	import { sharedCatalogue } from '#lib/directory/shared.js';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import { addTile } from '#lib/gallery/ops.js';
	import { GalleryStore } from '#lib/gallery/store.svelte.js';
	import AppShell from '#lib/ui/AppShell.svelte';
	import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte';
	import DirectorySheet from '#lib/ui/DirectorySheet.svelte';
	import GalleryView, { type Reveal } from '#lib/ui/GalleryView.svelte';
	import Landing from '#lib/ui/Landing.svelte';
	import { announce } from '#lib/util/announce.svelte.js';

	// `/` and `/directory` share this layout: opening the directory keeps the gallery, and its live tiles, mounted.
	let { children }: { children: Snippet } = $props();

	let firstWrite = $state<ConfirmDialog>();
	let store = $state<GalleryStore | null>(null);
	let currentPageKey = $state<string | undefined>(undefined);
	let reveal = $state<Reveal | null>(null);

	const directoryOpen = $derived(page.route.id === '/(home)/directory');
	const signedIn = $derived(session.status === 'signed-in');
	const ready = $derived(!!store && !store.loading && !store.loadError);
	const pages = $derived(ready && store ? store.gallery.pages : []);
	const currentPage = $derived(pages.find((p) => p.rkey === currentPageKey) ?? pages[0]);

	$effect(() => {
		const repo = session.status === 'signed-in' ? session.repo : undefined;
		if (!repo) {
			store = null;
			return;
		}
		const next = new GalleryStore({
			reader: repo,
			writer: repo,
			confirmFirstWrite: () => firstWrite?.open() ?? Promise.resolve(false),
			onAuthExpired: () => session.markExpired()
		});
		store = next;
		void next.load();
	});

	function openDirectory() {
		void goto('/directory', { state: { fromGallery: true } });
	}

	function closeDirectory() {
		if (page.route.id !== '/(home)/directory') return;
		if (page.state.fromGallery) history.back();
		else void goto('/', { replaceState: true });
	}

	async function addFromDirectory(tile: DirectoryTile, open: boolean): Promise<boolean> {
		const target = currentPage;
		if (!store || store.readOnly || !target) return false;
		const existing = target.tiles.find((t) => t.uri === tile.uri);
		const key = existing?.id ?? newTid();
		if (!existing) {
			const ok = await store.apply(addTile(target.rkey, { id: key, uri: tile.uri, addedAt: new Date().toISOString() }));
			if (!ok) return false;
			announce(`Added ${tile.name} to ${target.name}`);
		}
		if (open) {
			reveal = { page: target.rkey, key };
			closeDirectory();
		}
		return true;
	}

	function goToTile(tile: DirectoryTile) {
		const entry = currentPage?.tiles.find((t) => t.uri === tile.uri);
		if (!currentPage || !entry) return;
		reveal = { page: currentPage.rkey, key: entry.id };
		closeDirectory();
	}
</script>

<AppShell>
	{#if signedIn}
		{#if store?.loadError}
			<p class="status" role="alert">{store.loadError}</p>
		{:else if store && !store.loading}
			<GalleryView
				{store}
				editable={!store.readOnly}
				rememberAs="tessera:last:{session.did}"
				onOpenDirectory={openDirectory}
				onPageChange={(rkey) => (currentPageKey = rkey)}
				reveal={directoryOpen ? null : reveal}
				onRevealed={() => (reveal = null)}
			/>
		{/if}
	{:else if session.status !== 'loading'}
		<Landing />
	{/if}
</AppShell>

{@render children()}

{#if directoryOpen && session.status !== 'loading'}
	<DirectorySheet
		catalogue={sharedCatalogue()}
		{signedIn}
		{pages}
		{currentPage}
		canAdd={signedIn && ready && !!store && !store.readOnly}
		onAdd={addFromDirectory}
		onGoTo={goToTile}
		onClose={closeDirectory}
	/>
{/if}

<ConfirmDialog
	bind:this={firstWrite}
	title="Your gallery is public"
	body="Anyone can see your pages at tessera.renderg.host/@{session.handle ?? 'you'}."
	confirmLabel="Make my gallery"
	cancelLabel="Not now"
/>

<style>
	.status {
		display: grid;
		place-items: center;
		height: 100%;
		margin: 0;
		color: var(--muted);
	}
</style>
