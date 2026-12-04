<script lang="ts">
	import { session, signInErrorMessage } from '#lib/at/session.svelte.js';
	import { suggestAccounts, typeaheadQuery, type AccountSuggestion } from '#lib/at/typeahead.js';
	import { announce } from '#lib/util/announce.svelte.js';

	let { autofocus = false }: { autofocus?: boolean } = $props();

	let handle = $state('');
	let busy = $state(false);
	let error = $state('');
	const id = $props.id();

	/** Waits this long after the last keystroke before asking for suggestions. */
	const QUIET_MS = 150;

	// Account suggestions: an ARIA 1.2 combobox. Focus stays in the field; the arrow keys move
	// through the list by aria-activedescendant, Enter chooses, Escape closes.
	let suggestions = $state.raw<AccountSuggestion[]>([]);
	let active = $state(-1);
	let focused = $state(false);
	/** Closed by Escape or a choice, until the next keystroke. */
	let dismissed = $state(false);
	const open = $derived(focused && !dismissed && suggestions.length > 0);
	const answered = new Map<string, AccountSuggestion[]>();

	$effect(() => {
		const q = typeaheadQuery(handle);
		if (!q) {
			show([]);
			return;
		}
		const known = answered.get(q);
		if (known) {
			show(known);
			return;
		}
		const ac = new AbortController();
		const timer = setTimeout(async () => {
			const found = await suggestAccounts(q, { signal: ac.signal });
			if (ac.signal.aborted) return;
			answered.set(q, found);
			show(found);
		}, QUIET_MS);
		return () => {
			clearTimeout(timer);
			ac.abort();
		};
	});

	function show(found: AccountSuggestion[]) {
		suggestions = found;
		active = -1;
		if (focused && !dismissed && found.length > 0)
			announce(`${found.length} ${found.length === 1 ? 'account' : 'accounts'} found. Use the up and down arrows to choose.`);
	}

	function choose(account: AccountSuggestion) {
		handle = account.handle;
		dismissed = true;
		active = -1;
		error = '';
	}

	function onkeydown(event: KeyboardEvent) {
		const n = suggestions.length;
		if (event.key === 'ArrowDown' && n > 0) {
			event.preventDefault();
			if (!open) {
				dismissed = false;
				active = 0;
			} else active = (active + 1) % n;
		} else if (event.key === 'ArrowUp' && open) {
			event.preventDefault();
			active = active <= 0 ? n - 1 : active - 1;
		} else if (event.key === 'Enter' && open && active >= 0) {
			// Choosing fills the field; a second Enter signs in.
			event.preventDefault();
			choose(suggestions[active]);
		} else if (event.key === 'Escape' && open) {
			event.preventDefault();
			event.stopPropagation();
			dismissed = true;
			active = -1;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const value = handle.trim().replace(/^@/, '');
		if (!value) {
			error = 'Enter your handle to sign in.';
			return;
		}
		dismissed = true;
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
		<div class="field">
			<!-- svelte-ignore a11y_autofocus -->
			<input
				id="{id}-handle"
				name="handle"
				type="text"
				role="combobox"
				inputmode="url"
				autocomplete="off"
				autocapitalize="none"
				spellcheck="false"
				placeholder="you.bsky.social"
				bind:value={handle}
				aria-autocomplete="list"
				aria-expanded={open}
				aria-controls="{id}-accounts"
				aria-activedescendant={open && active >= 0 ? `${id}-account-${active}` : undefined}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? `${id}-error` : undefined}
				oninput={() => (dismissed = false)}
				onfocus={() => (focused = true)}
				onblur={() => (focused = false)}
				{onkeydown}
				{autofocus}
			/>
			<!-- Pressing on the list mustn't take focus from the field (that would close it before the click). -->
			<ul id="{id}-accounts" class="accounts" role="listbox" aria-label="Accounts" hidden={!open} onmousedown={(e) => e.preventDefault()}>
				{#each suggestions as account, i (account.did)}
					<!-- Reached by aria-activedescendant from the field, which keeps focus: no key handling of its own. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{id}-account-{i}"
						role="option"
						tabindex="-1"
						aria-selected={i === active}
						class:active={i === active}
						onclick={() => choose(account)}
					>
						{#if account.avatar}
							<img class="avatar" src={account.avatar} alt="" width="32" height="32" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
						{:else}
							<span class="avatar initial" aria-hidden="true">{(account.displayName ?? account.handle).slice(0, 1).toUpperCase()}</span>
						{/if}
						<span class="who">
							{#if account.displayName}<span class="name">{account.displayName}</span>{' '}{/if}<span class="handle"
								>@{account.handle}</span
							>
						</span>
					</li>
				{/each}
			</ul>
		</div>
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
	.field {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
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
	.accounts {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		right: 0;
		z-index: 30;
		margin: 0;
		padding: 4px;
		list-style: none;
		max-height: min(22rem, 50vh);
		overflow-y: auto;
		background: var(--surface-raised);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-lift);
	}
	li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--target);
		padding: 4px var(--space-2);
		border-radius: calc(var(--radius-control) - 4px);
		cursor: pointer;
	}
	li.active,
	li:hover {
		background: var(--accent-soft);
	}
	.avatar {
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		object-fit: cover;
		background: var(--surface-sunken);
	}
	.initial {
		display: grid;
		place-items: center;
		color: var(--muted);
		font-weight: 700;
		font-size: 0.85rem;
	}
	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.25;
	}
	.name,
	.handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		font-weight: 600;
	}
	.handle {
		color: var(--muted);
		font-size: 0.85rem;
	}
	/* The tint lowers the muted colour's contrast: full ink while highlighted. */
	li.active .handle,
	li:hover .handle {
		color: var(--ink);
	}
	@media (forced-colors: active) {
		li.active {
			outline: 2px solid Highlight;
			outline-offset: -2px;
		}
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
