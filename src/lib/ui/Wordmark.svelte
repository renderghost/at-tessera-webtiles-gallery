<script lang="ts">
	import Mark from './Mark.svelte';

	let { size = 28, mark = true }: { size?: number; mark?: boolean } = $props();
</script>

<span class="wordmark" style:--size="{size}px">
	{#if mark}<Mark size={Math.round(size * 1.05)} />{/if}
	<span class="word">Tessera</span>
</span>

<style>
	.wordmark {
		display: inline-flex;
		align-items: center;
		gap: calc(var(--size) * 0.32);
		color: var(--ink);
	}
	.word {
		font-family: var(--font-display);
		font-size: var(--size);
		font-weight: 900;
		font-variation-settings: 'SOFT' 100, 'WONK' 0;
		letter-spacing: -0.03em;
		line-height: 1;
	}
</style>
