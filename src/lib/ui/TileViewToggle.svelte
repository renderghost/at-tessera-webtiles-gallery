<script lang="ts">
	import CornersOut from 'phosphor-svelte/lib/CornersOut';
	import type { ViewChoice } from './GalleryView.svelte';

	/** The current tile's view (issue #5): pressed, it runs at its declared size; not, it fills the card. */
	let { choice }: { choice: ViewChoice } = $props();
</script>

<button type="button" class="header-btn view-toggle" class:on={choice.actual} aria-pressed={choice.actual} onclick={choice.toggle}>
	<CornersOut size={20} aria-hidden="true" />
	<span class="label">Actual size</span>
</button>

<style>
	.view-toggle.on {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--paper);
	}
</style>
