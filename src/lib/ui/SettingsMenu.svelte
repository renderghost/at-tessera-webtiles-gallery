<script lang="ts">
	import GearSix from 'phosphor-svelte/lib/GearSix';
	import SignOut from 'phosphor-svelte/lib/SignOut';
	import { session } from '#lib/at/session.svelte.js';
	import { useTheme, type ThemePreference } from '#lib/util/theme.svelte.js';
	import ContextMenu, { type MenuItem } from './ContextMenu.svelte';

	/** The header's settings (§11): the theme, and signing out. */
	const theme = useTheme();
	let button = $state<HTMLButtonElement>();
	let at = $state<{ x: number; y: number } | null>(null);

	const signedIn = $derived(session.status === 'signed-in');
	const handle = $derived(session.handle ?? session.did);
	const CHOICES: [ThemePreference, string][] = [
		['system', 'Match system'],
		['light', 'Light'],
		['dark', 'Dark']
	];
	const items = $derived<MenuItem[]>([
		...CHOICES.map(([value, label]) => ({ label, checked: theme.preference === value, action: () => theme.setPreference(value) })),
		...(signedIn ? [{ label: 'Sign out', icon: SignOut, divided: true, action: () => void session.signOut() }] : [])
	]);

	function open() {
		const box = button?.getBoundingClientRect();
		if (!box) return;
		at = { x: box.right, y: box.bottom + 4 };
	}

	function close(restoreFocus: boolean) {
		at = null;
		if (restoreFocus) button?.focus();
	}
</script>

<button
	bind:this={button}
	type="button"
	class="header-btn settings"
	aria-label={signedIn ? `Settings for @${handle}` : 'Settings'}
	aria-haspopup="menu"
	aria-expanded={at !== null}
	onclick={() => (at ? close(true) : open())}
>
	{#if signedIn}<span class="label who" data-testid="account-handle">@{handle}</span>{/if}
	<GearSix size={20} aria-hidden="true" />
</button>

{#if at}
	<ContextMenu label="Settings" {items} x={at.x} y={at.y} onClose={close} />
{/if}

<style>
	.who {
		font-family: var(--font-mono);
		font-size: 0.85rem;
		max-width: 22ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
