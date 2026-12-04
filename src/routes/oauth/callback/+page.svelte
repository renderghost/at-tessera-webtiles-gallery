<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { completeSignIn } from '#lib/at/oauth.js';
	import { takeReturn } from '#lib/at/return-to.js';
	import { session } from '#lib/at/session.svelte.js';
	import Wordmark from '#lib/ui/Wordmark.svelte';

	let failure = $state('');
	let back = $state('/');

	onMount(async () => {
		back = takeReturn();
		const params = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
		// Scrub the code from the address bar so it can't be replayed or bookmarked.
		history.replaceState(null, '', location.pathname);
		if (params.get('error')) {
			failure = params.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Sign-in failed. Try again.';
			return;
		}
		try {
			const { did } = await completeSignIn(params);
			session.remember(did);
			await session.reload();
			await goto(back, { replaceState: true });
		} catch {
			failure = 'Sign-in failed. Try again.';
		}
	});
</script>

<svelte:head><title>Signing in — Tessera</title></svelte:head>

<main>
	<Wordmark size={32} />
	{#if failure}
		<p role="alert">{failure}</p>
		<a href={back}>Back to Tessera</a>
	{:else}
		<p aria-live="polite">Signing you in…</p>
	{/if}
</main>

<style>
	main {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-4);
		min-height: 100dvh;
		padding: var(--space-5);
		text-align: center;
	}
	a {
		color: var(--accent);
	}
</style>
