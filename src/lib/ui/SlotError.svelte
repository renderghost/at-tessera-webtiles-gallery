<script lang="ts">
	import type { SlotAction, SlotState } from '#lib/tiles/runtime.js';

	interface Props {
		error: Extract<SlotState, { kind: 'error' }>;
		onAction: (action: SlotAction) => void;
	}
	let { error, onAction }: Props = $props();

	const LABELS: Record<SlotAction, string> = {
		retry: 'Try again',
		'reload-app': 'Reload Tessera',
		remove: 'Remove',
		none: ''
	};
</script>

<div class="error" role="status">
	<p>{error.message}</p>
	{#if error.action !== 'none'}
		<button type="button" class:danger={error.action === 'remove'} onclick={() => onAction(error.action)}>
			{LABELS[error.action]}
		</button>
	{/if}
</div>

<style>
	.error {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-5);
		text-align: center;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		backdrop-filter: blur(6px);
	}
	p {
		margin: 0;
		max-width: 32ch;
		font-weight: 600;
		line-height: 1.4;
	}
	button {
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 1.5px solid var(--ink);
		border-radius: var(--radius-pill);
		background: var(--surface-raised);
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	button.danger {
		border-color: var(--danger);
		color: var(--danger);
	}
</style>
