<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { newTid } from '#lib/at/ids.js';
	import { resolveActor } from '#lib/at/identity.js';
	import { publicRepo, type RepoReader, type RepoWriter } from '#lib/at/repo.js';
	import { session } from '#lib/at/session.svelte.js';
	import { sharedCatalogue } from '#lib/directory/shared.js';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import { addTile } from '#lib/gallery/ops.js';
	import { GalleryStore } from '#lib/gallery/store.svelte.js';
	import AppShell from '#lib/ui/AppShell.svelte';
	import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte';
	import Rows from 'phosphor-svelte/lib/Rows';
	import DirectorySheet from '#lib/ui/DirectorySheet.svelte';
	import GallerySkeleton from '#lib/ui/GallerySkeleton.svelte';
	import OfflineBanner from '#lib/ui/OfflineBanner.svelte';
	import { connection } from '#lib/util/connection.svelte.js';
	import EditModeToggle from '#lib/ui/EditModeToggle.svelte';
	import GalleryView, { type Reveal, type ViewChoice } from '#lib/ui/GalleryView.svelte';
	import Landing from '#lib/ui/Landing.svelte';
	import NoticeBar from '#lib/ui/NoticeBar.svelte';
	import ReauthPrompt from '#lib/ui/ReauthPrompt.svelte';
	import TileViewToggle from '#lib/ui/TileViewToggle.svelte';
	import { topmost } from '#lib/ui/topmost.js';
	import { announce } from '#lib/util/announce.svelte.js';

	// `/` and `/directory` share this layout: opening the directory keeps the gallery, and its live tiles, mounted.
	let { children }: { children: Snippet } = $props();

	let firstWrite = $state<ConfirmDialog>();
	let store = $state<GalleryStore | null>(null);
	let currentPageKey = $state<string | undefined>(undefined);
	let reveal = $state<Reveal | null>(null);
	let editing = $state(false);
	let organising = $state(false);
	let viewChoice = $state<ViewChoice | null>(null);

	const directoryOpen = $derived(page.route.id === '/(home)/directory');
	const signedIn = $derived(session.status === 'signed-in');
	// The gallery belongs to the account, not to a live session: when the session ends it stays on screen, read-only (§8).
	const account = $derived(session.status === 'signed-in' || session.status === 'expired' ? session.did : undefined);
	let unavailable = $state(false);
	const ready = $derived(!!store && !store.loading && !store.loadError);
	const pages = $derived(ready && store ? store.gallery.pages : []);
	const currentPage = $derived(pages.find((p) => p.rkey === currentPageKey) ?? pages[0]);
	// Offline (§10), nothing can be saved, so nothing offers to change.
	const canEdit = $derived(ready && !!store && !store.readOnly && connection.online);

	// The session ended (§8): one prompt says so, so the store's own "session has ended" notice stays quiet.
	const reauth = $derived(session.status === 'expired');
	// Offline, the banner says it once, for the gallery and the tiles alike.
	const notice = $derived(
		store?.notice && !(reauth && store.notice.kind === 'auth-expired') && !(store.notice.kind === 'offline' && !connection.online)
			? store.notice
			: null
	);

	// Back online: fetch the gallery again without taking it off the screen, so it can be edited.
	let wasOnline = connection.online;
	$effect(() => {
		const online = connection.online;
		if (online && !wasOnline) {
			const s = untrack(() => store);
			if (s && !s.loading && (s.readOnly || s.notice?.kind === 'offline' || s.notice?.kind === 'unreachable')) void s.load({ quiet: true });
		}
		wasOnline = online;
	});
	$effect(() => {
		if (notice) announce(notice.message);
	});

	// A gallery that can't be edited (yet, or any more) has nothing to organise.
	$effect(() => {
		if (canEdit) return;
		editing = false;
		organising = false;
	});

	$effect(() => {
		const did = account;
		store = null;
		unavailable = false;
		if (!did) return;
		let cancelled = false;
		let opened: GalleryStore | undefined;
		const open = (reader: RepoReader, writer?: RepoWriter) => {
			const next = new GalleryStore({
				reader,
				writer,
				confirmFirstWrite: () => firstWrite?.open() ?? Promise.resolve(false),
				onAuthExpired: () => session.markExpired()
			});
			store = opened = next;
			void next.load();
		};
		// Read once: the session ending later leaves this store in place, which then refuses edits itself.
		const repo = untrack(() => session.repo);
		if (repo) open(repo, repo);
		else
			// Ended before this visit: the gallery is public, so read it without a session.
			resolveActor(did).then(
				(actor) => !cancelled && open(publicRepo(actor)),
				() => !cancelled && (unavailable = true)
			);
		return () => {
			cancelled = true;
			opened?.dispose();
		};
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

	// An upload was published (§5.5): show it where it already is, or add it to this page.
	function publishedTile(tile: DirectoryTile): Promise<boolean> | boolean {
		for (const p of pages) {
			const entry = p.tiles.find((t) => t.uri === tile.uri);
			if (!entry) continue;
			reveal = { page: p.rkey, key: entry.id, reload: true };
			closeDirectory();
			return true;
		}
		return addFromDirectory(tile, true);
	}

	function goToTile(tile: DirectoryTile) {
		const entry = currentPage?.tiles.find((t) => t.uri === tile.uri);
		if (!currentPage || !entry) return;
		reveal = { page: currentPage.rkey, key: entry.id };
		closeDirectory();
	}
</script>

{#snippet galleryActions()}
	<!-- The owner's choice is saved, so like every change it's offered only while it can be. -->
	{#if viewChoice && canEdit && !directoryOpen}<TileViewToggle choice={viewChoice} />{/if}
	{#if canEdit && !directoryOpen}
		<EditModeToggle bind:editing />
		<button type="button" class="header-btn" onclick={() => (organising = true)}>
			<Rows size={20} aria-hidden="true" />
			<span class="label">Organise</span>
		</button>
	{/if}
{/snippet}

{#snippet offlineBanner()}
	{#if !connection.online}<OfflineBanner />{/if}
{/snippet}

<AppShell actions={galleryActions} banner={offlineBanner}>
	{#if account}
		{#if unavailable}
			<p class="status" role="alert">We couldn’t load this gallery.</p>
		{:else if store?.loadError}
			<p class="status" role="alert">{store.loadError}</p>
		{:else if store && !store.loading}
			<GalleryView
				{store}
				editable={canEdit}
				rememberAs="tessera:last:{session.did}"
				onOpenDirectory={openDirectory}
				onPageChange={(rkey) => (currentPageKey = rkey)}
				onViewChoice={(choice) => (viewChoice = choice)}
				reveal={directoryOpen ? null : reveal}
				onRevealed={() => (reveal = null)}
				{editing}
				bind:organising
			/>
		{:else}
			<GallerySkeleton />
		{/if}
	{:else if session.status !== 'loading'}
		<Landing />
	{/if}
</AppShell>

{@render children()}

{#if directoryOpen && session.status !== 'loading'}
	<DirectorySheet
		catalogue={sharedCatalogue()}
		signedIn={!!account}
		{pages}
		{currentPage}
		canAdd={signedIn && canEdit}
		onAdd={addFromDirectory}
		onGoTo={goToTile}
		publisher={signedIn && session.repo && canEdit ? { repo: session.repo, handle: session.handle ?? session.did ?? '' } : undefined}
		onPublished={publishedTile}
		onClose={closeDirectory}
	/>
{/if}

{#if reauth || notice}
	<!-- Moved into whichever modal sheet is on top: anything left behind one is inert. -->
	<div class="toasts" use:topmost>
		{#if reauth}<ReauthPrompt />{/if}
		{#if notice}<NoticeBar {notice} onDismiss={() => store?.dismissNotice()} />{/if}
	</div>
{/if}

<ConfirmDialog
	bind:this={firstWrite}
	title="Your gallery is public"
	body="Anyone can see your pages at tessera.renderg.host/@{session.handle ?? 'you'}."
	confirmLabel="Make my gallery"
	cancelLabel="Not now"
/>

<style>
	.toasts {
		position: fixed;
		z-index: 70;
		top: calc(var(--safe-top) + 64px);
		left: 50%;
		display: grid;
		gap: var(--space-2);
		justify-items: center;
		width: max-content;
		max-width: calc(100vw - 2 * var(--space-4));
		transform: translateX(-50%);
		pointer-events: none;
	}
	.status {
		display: grid;
		place-items: center;
		height: 100%;
		margin: 0;
		color: var(--muted);
	}
</style>
