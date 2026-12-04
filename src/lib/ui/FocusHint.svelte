<script lang="ts">
	let { visible }: { visible: boolean } = $props();
</script>

{#if visible}
	<div class="hint" role="status" data-testid="focus-hint">Keys go to the tile. Click outside it to navigate.</div>
{/if}

<style>
	.hint {
		position: absolute;
		left: 50%;
		bottom: var(--space-2);
		transform: translateX(-50%);
		z-index: 5;
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius-pill);
		background: var(--ink);
		color: var(--paper);
		font-size: 0.8rem;
		white-space: nowrap;
		pointer-events: none;
	}
</style>
