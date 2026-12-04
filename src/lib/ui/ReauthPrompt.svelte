<script lang="ts">
	import { onMount } from 'svelte';
	import { session, signInErrorMessage } from '#lib/at/session.svelte.js';
	import { announce } from '#lib/util/announce.svelte.js';

	/** The session has ended (§8): the gallery stays, read-only, until you sign in again as the same account. */
	let leaving = $state(false);
	let error = $state('');
	let button = $state<HTMLButtonElement>();

	onMount(() => {
		// Said, not only shown: the edit that found the session ended has just been put back.
		announce('Your session has ended. Sign in again to keep editing. Your gallery is safe.');
		// Editing closes with it (Organise, edit mode), which can leave focus nowhere: it comes here.
		const t = setTimeout(() => {
			const at = document.activeElement;
			if (!at || at === document.body || !at.isConnected) button?.focus();
		}, 50);
		return () => clearTimeout(t);
	});

	async function signInAgain() {
		leaving = true;
		error = '';
		try {
			// Comes back to the gallery, which remembers the page and tile you were on.
			await session.reauthenticate();
		} catch (err) {
			error = signInErrorMessage(err);
			leaving = false;
		}
	}
</script>

<div class="toast" data-testid="reauth" role="group" aria-labelledby="reauth-title">
	<div class="text">
		<p class="title" id="reauth-title">Your session has ended</p>
		<p class="sub">{error || 'Sign in again to keep editing. Your gallery is safe.'}</p>
	</div>
	<button bind:this={button} type="button" class="go" disabled={leaving} onclick={signInAgain}>{leaving ? 'Signing in…' : 'Sign in again'}</button>
</div>

<style>
	.toast {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		max-width: min(560px, calc(100vw - 2 * var(--space-4)));
		padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
		outline: 1.5px solid var(--accent);
		pointer-events: auto;
	}
	p {
		margin: 0;
	}
	.title {
		font-weight: 700;
	}
	.sub {
		color: var(--muted);
		font-size: 0.88rem;
	}
	.go {
		flex: none;
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-control);
		background: var(--accent);
		color: var(--accent-ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.go:disabled {
		opacity: 0.6;
		cursor: progress;
	}
</style>
