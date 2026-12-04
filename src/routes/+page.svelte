<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '#lib/at/session.svelte.js';
	import { GalleryStore } from '#lib/gallery/store.svelte.js';
	import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte';
	import GalleryView from '#lib/ui/GalleryView.svelte';
	import SignInForm from '#lib/ui/SignInForm.svelte';
	import Wordmark from '#lib/ui/Wordmark.svelte';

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

	onMount(() => {
		void session.init();
	});
</script>

<svelte:head><title>Tessera</title></svelte:head>

<div class="app">
	<header>
		<Wordmark size={26} />
		<div class="account">
			{#if session.status === 'signed-in'}
				<span class="who" data-testid="account-handle">@{session.handle ?? session.did}</span>
				<button type="button" onclick={() => session.signOut()}>Sign out</button>
			{/if}
		</div>
	</header>

	<main>
		{#if session.status === 'signed-out' || session.status === 'expired'}
			<section class="welcome">
				<h1>Your gallery of web tiles</h1>
				<SignInForm />
			</section>
		{:else if store && !store.loading}
			<GalleryView {store} editable={!store.readOnly} onOpenDirectory={() => {}} />
		{/if}
	</main>
</div>

<ConfirmDialog
	bind:this={firstWrite}
	title="Make your gallery public?"
	body="Your gallery is public at tessera.renderg.host/@{session.handle ?? 'you'}. Anyone can see your pages."
	confirmLabel="Continue"
/>

<style>
	.app {
		display: grid;
		grid-template-rows: auto 1fr;
		height: 100dvh;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: calc(var(--space-3) + var(--safe-top)) var(--space-4) var(--space-3);
	}
	.account {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.who {
		font-family: var(--font-mono);
		font-size: 0.9rem;
	}
	main {
		position: relative;
		min-height: 0;
		display: grid;
	}
	.welcome {
		place-self: center;
		width: min(420px, 100%);
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4);
	}
	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		letter-spacing: -0.02em;
		font-size: 2rem;
		line-height: 1.1;
	}
	button {
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: transparent;
	}
</style>
