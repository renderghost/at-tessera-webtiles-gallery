<script lang="ts">
	import { onMount } from 'svelte';
	import { announcer } from '#lib/util/announce.svelte.js';

	/**
	 * `scoped`: this one sits inside a modal dialog. Everything outside the topmost modal is inert,
	 * a live region included, so a dialog that announces carries its own. Only the most recently
	 * opened scoped region speaks; the page's own steps aside while any is open.
	 */
	let { scoped = false }: { scoped?: boolean } = $props();
	const me = Symbol('scope');

	onMount(() => {
		if (!scoped) return;
		announcer.scopes = [...announcer.scopes, me];
		return () => (announcer.scopes = announcer.scopes.filter((s) => s !== me));
	});

	const speaks = $derived(scoped ? announcer.scopes.at(-1) === me : announcer.scopes.length === 0);
</script>

{#if speaks}
	<div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="announcer">{announcer.message}</div>
{/if}
