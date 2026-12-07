<script lang="ts">
	import { goto } from '$app/navigation';
	import { actorFromParam } from '#lib/at/actor-param.js';
	import { resolveActor, type Actor } from '#lib/at/identity.js';
	import { publicRepo } from '#lib/at/repo.js';
	import { GalleryStore } from '#lib/gallery/store.svelte.js';
	import AppShell from './AppShell.svelte';
	import GallerySkeleton from './GallerySkeleton.svelte';
	import GalleryView, { type ViewChoice } from './GalleryView.svelte';
	import TileViewToggle from './TileViewToggle.svelte';

	let { actorParam, pageRkey }: { actorParam: string; pageRkey?: string } = $props();

	let actor = $state<Actor | null>(null);
	let store = $state<GalleryStore | null>(null);
	let notFound = $state(false);
	let viewChoice = $state<ViewChoice | null>(null);

	$effect(() => {
		const wanted = actorFromParam(actorParam);
		let cancelled = false;
		actor = null;
		store = null;
		notFound = false;
		resolveActor(wanted).then(
			(found) => {
				if (cancelled) return;
				actor = found;
				const next = new GalleryStore({ reader: publicRepo(found), confirmFirstWrite: async () => false });
				store = next;
				void next.load();
			},
			() => {
				if (!cancelled) notFound = true;
			}
		);
		return () => {
			cancelled = true;
		};
	});

	const name = $derived(actor ? `@${actor.handle ?? actor.did}` : `@${actorFromParam(actorParam)}`);
</script>

<svelte:head><title>{name}’s tiles · Tessera</title></svelte:head>

{#snippet actions()}
	{#if viewChoice}<TileViewToggle choice={viewChoice} />{/if}
{/snippet}

<AppShell title="{name}’s tiles" {actions}>
	{#if notFound}
		<p class="status" role="alert">We couldn’t find that gallery.</p>
	{:else if store?.loadError}
		<p class="status" role="alert">{store.loadError}</p>
	{:else if store && !store.loading}
		<GalleryView
			{store}
			editable={false}
			initialPage={pageRkey}
			onOpenDirectory={() => goto('/directory')}
			onViewChoice={(choice) => (viewChoice = choice)}
		/>
	{:else}
		<GallerySkeleton label="Loading {name}’s tiles" />
	{/if}
</AppShell>

<style>
	.status {
		display: grid;
		place-items: center;
		height: 100%;
		margin: 0;
		color: var(--muted);
	}
</style>
