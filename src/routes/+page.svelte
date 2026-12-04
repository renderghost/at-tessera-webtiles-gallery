<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '#lib/at/session.svelte.js';
	import SignInForm from '#lib/ui/SignInForm.svelte';
	import Wordmark from '#lib/ui/Wordmark.svelte';

	onMount(() => {
		void session.init();
	});
</script>

<svelte:head><title>Tessera</title></svelte:head>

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
	{/if}
</main>

<style>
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
		display: grid;
		place-items: center;
		min-height: 70dvh;
		padding: var(--space-4);
	}
	.welcome {
		width: min(420px, 100%);
		display: grid;
		gap: var(--space-4);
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
