<script lang="ts">
	import { goto } from '$app/navigation';
	import { session } from '#lib/at/session.svelte.js';
	import { GalleryStore } from '#lib/gallery/store.svelte.js';
	import AppShell from '#lib/ui/AppShell.svelte';
	import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte';
	import GalleryView from '#lib/ui/GalleryView.svelte';
	import Landing from '#lib/ui/Landing.svelte';

	let firstWrite = $state<ConfirmDialog>();
	let store = $state<GalleryStore | null>(null);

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
</script>

<svelte:head><title>Tessera</title></svelte:head>

<AppShell>
	{#if session.status === 'signed-in'}
		{#if store?.loadError}
			<p class="status" role="alert">{store.loadError}</p>
		{:else if store && !store.loading}
			<GalleryView
				{store}
				editable={!store.readOnly}
				rememberAs="tessera:last:{session.did}"
				onOpenDirectory={() => goto('/directory')}
			/>
		{/if}
	{:else if session.status !== 'loading'}
		<Landing />
	{/if}
</AppShell>

<ConfirmDialog
	bind:this={firstWrite}
	title="Make your gallery public?"
	body="Your gallery is public at tessera.renderg.host/@{session.handle ?? 'you'}. Anyone can see your pages."
	confirmLabel="Continue"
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
