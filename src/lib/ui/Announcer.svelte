<script lang="ts">
	import { onMount } from 'svelte';
	import { announcer } from '#lib/util/announce.svelte.js';

	/**
	 * `scoped`: this one sits inside a modal sheet. Everything outside an open modal dialog is inert,
	 * a live region included, so a sheet that announces carries its own, and the page's steps aside.
	 */
	let { scoped = false }: { scoped?: boolean } = $props();

	onMount(() => {
		if (!scoped) return;
		announcer.scoped++;
		return () => announcer.scoped--;
	});
</script>

{#if scoped || announcer.scoped === 0}
	<div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="announcer">{announcer.message}</div>
{/if}
