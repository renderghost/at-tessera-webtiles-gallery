<script lang="ts">
	import X from 'phosphor-svelte/lib/X';
	import type { GalleryNotice } from '#lib/gallery/store.svelte.js';

	/** What the store has to say (a save failed, a conflict was reloaded, you're offline), until dismissed. */
	let { notice, onDismiss }: { notice: GalleryNotice; onDismiss: () => void } = $props();
</script>

<!-- Not a live region: the shell announces the message, through whichever live region is listening. -->
<div class="toast" class:warn={notice.kind !== 'conflict-reloaded'} data-testid="notice">
	<p>{notice.message}</p>
	<button type="button" class="dismiss" aria-label="Dismiss" title="Dismiss" onclick={onDismiss}>
		<X size={16} weight="bold" aria-hidden="true" />
	</button>
</div>

<style>
	.toast {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		max-width: min(560px, calc(100vw - 2 * var(--space-4)));
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
		border-radius: var(--radius-control);
		background: var(--ink);
		color: var(--paper);
		box-shadow: var(--shadow-lift);
		pointer-events: auto;
	}
	.warn {
		border-left: 4px solid var(--danger);
	}
	p {
		margin: 0;
		font-size: 0.92rem;
		font-weight: 500;
	}
	.dismiss {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		color: inherit;
		cursor: pointer;
	}
	.dismiss:hover {
		background: color-mix(in srgb, var(--paper) 16%, transparent);
	}
</style>
