<script lang="ts">
	import { session, signInErrorMessage } from '#lib/at/session.svelte.js';

	let { autofocus = false }: { autofocus?: boolean } = $props();

	let handle = $state('');
	let busy = $state(false);
	let error = $state('');
	const id = $props.id();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const value = handle.trim();
		if (!value) {
			error = 'Enter your handle to sign in.';
			return;
		}
		busy = true;
		error = '';
		try {
			await session.signIn(value);
		} catch (err) {
			error = signInErrorMessage(err);
			busy = false;
		}
	}
</script>

<form class="signin" onsubmit={submit} novalidate>
	<label for="{id}-handle">Your handle</label>
	<div class="row">
		<!-- svelte-ignore a11y_autofocus -->
		<input
			id="{id}-handle"
			name="handle"
			type="text"
			inputmode="url"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			placeholder="you.bsky.social"
			bind:value={handle}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}-error` : undefined}
			{autofocus}
		/>
		<button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
	</div>
	{#if error}
		<p class="error" id="{id}-error" role="alert">{error}</p>
	{/if}
</form>

<style>
	.signin {
		display: grid;
		gap: var(--space-2);
	}
	label {
		font-weight: 600;
		font-size: 0.9rem;
	}
	.row {
		display: flex;
		gap: var(--space-2);
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
	}
	input:focus-visible {
		outline: none;
		border-color: var(--accent);
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	button {
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-control);
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 650;
	}
	button:disabled {
		opacity: 0.7;
		cursor: progress;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.9rem;
	}
</style>
