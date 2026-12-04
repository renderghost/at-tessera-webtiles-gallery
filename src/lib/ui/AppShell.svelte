<script lang="ts">
	import type { Snippet } from 'svelte';
	import CircleHalf from 'phosphor-svelte/lib/CircleHalf';
	import Moon from 'phosphor-svelte/lib/Moon';
	import Sun from 'phosphor-svelte/lib/Sun';
	import { session } from '#lib/at/session.svelte.js';
	import { useTheme, type ThemePreference } from '#lib/util/theme.svelte.js';
	import Wordmark from './Wordmark.svelte';

	interface Props {
		/** A heading beside the wordmark, e.g. "@alice.test’s tiles". */
		title?: string;
		/** Buttons for the gallery (Edit, Organise), before the theme button. Style them with `header-btn`. */
		actions?: Snippet;
		/** A notice across the page, under the header (the offline banner). */
		banner?: Snippet;
		children: Snippet;
	}
	let { title, actions, banner, children }: Props = $props();

	const theme = useTheme();
	const NEXT: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' };
	const LABEL: Record<ThemePreference, string> = {
		system: 'Theme: follows your system',
		light: 'Theme: light',
		dark: 'Theme: dark'
	};
</script>

<div class="shell">
	<header>
		<a class="home" href="/" aria-label="Tessera home"><Wordmark size={24} /></a>
		{#if title}<h1 class="title">{title}</h1>{/if}
		<div class="actions">
			{@render actions?.()}
			<button
				type="button"
				class="icon"
				aria-label={LABEL[theme.preference]}
				title={LABEL[theme.preference]}
				onclick={() => theme.setPreference(NEXT[theme.preference])}
			>
				{#if theme.preference === 'light'}<Sun size={20} aria-hidden="true" />{:else if theme.preference === 'dark'}<Moon size={20} aria-hidden="true" />{:else}<CircleHalf aria-hidden="true"
						size={20}
					/>{/if}
			</button>
			{#if session.status === 'signed-in'}
				<span class="who" data-testid="account-handle">@{session.handle ?? session.did}</span>
				<button type="button" class="text" onclick={() => session.signOut()}>Sign out</button>
			{:else if title}
				<a class="text" href="/">Sign in</a>
			{/if}
		</div>
	</header>
	<div class="banner">{@render banner?.()}</div>
	<main>
		{@render children()}
	</main>
</div>

<style>
	.shell {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr);
		height: 100dvh;
		padding-left: var(--safe-left);
		padding-right: var(--safe-right);
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		padding: calc(var(--space-2) + var(--safe-top)) var(--space-4) var(--space-2);
		min-width: 0;
	}
	.home {
		display: inline-flex;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}
	.title {
		margin: 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: var(--font-body);
		font-size: 1rem;
		font-weight: 600;
		color: var(--muted);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}
	.who {
		font-family: var(--font-mono);
		font-size: 0.85rem;
		max-width: 22ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.icon,
	.text,
	.actions :global(.header-btn) {
		display: inline-grid;
		place-items: center;
		min-width: var(--target);
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: transparent;
		color: var(--ink);
		font: inherit;
		font-size: 0.9rem;
		text-decoration: none;
		cursor: pointer;
	}
	.icon {
		padding: 0;
		border-color: transparent;
	}
	main {
		position: relative;
		min-height: 0;
	}
	.actions :global(.header-btn) {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
	}
	@media (max-width: 640px) {
		.who {
			display: none;
		}
		/* Phones keep the icon; the word stays for screen readers. */
		.actions :global(.header-btn .label) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.actions :global(.header-btn:has(.label)) {
			padding: 0;
		}
	}
</style>
