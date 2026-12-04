<script lang="ts">
	import WifiSlash from 'phosphor-svelte/lib/WifiSlash';

	/** No connection (§10): what still works, and what doesn't. */
</script>

<p class="offline" role="status" data-testid="offline-banner">
	<WifiSlash size={18} aria-hidden="true" />
	<span>You’re offline. Your pages are shown from this device; tiles need a connection to run.</span>
</p>

<style>
	.offline {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		margin: 0 var(--space-4) var(--space-2);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-control);
		background: var(--surface-sunken);
		color: var(--ink);
		font-size: 0.875rem;
		text-align: center;
	}
	.offline :global(svg) {
		flex: none;
	}
</style>
