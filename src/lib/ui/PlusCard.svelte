<script lang="ts">
	import Plus from 'phosphor-svelte/lib/Plus';

	interface Props {
		onAdd: () => void;
		hint?: string;
		current: boolean;
	}
	let { onAdd, hint, current }: Props = $props();
</script>

<button type="button" class="plus" class:current aria-label="Add tiles" onclick={onAdd} data-testid="plus-card">
	<Plus size="34%" weight="light" aria-hidden="true" />
	{#if hint}<span class="hint">{hint}</span>{/if}
</button>

<style>
	.plus {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-3);
		border: 2px dashed var(--line);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
		transition:
			border-color var(--dur-quick),
			color var(--dur-quick),
			background var(--dur-quick);
	}
	.plus:hover,
	.plus.current {
		border-color: var(--accent);
		color: var(--accent);
	}
	.plus:hover {
		background: var(--accent-soft);
	}
	.hint {
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 600;
		font-size: clamp(1rem, 2.4vw, 1.4rem);
		color: var(--ink);
	}
</style>
