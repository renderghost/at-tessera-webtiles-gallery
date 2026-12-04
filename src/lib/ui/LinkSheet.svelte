<script lang="ts">
	import ArrowSquareOut from 'phosphor-svelte/lib/ArrowSquareOut';
	import Copy from 'phosphor-svelte/lib/Copy';

	interface Props {
		url: URL | null;
		onOpen: () => void;
		onDismiss: () => void;
	}
	let { url, onOpen, onDismiss }: Props = $props();

	let dialog = $state<HTMLDialogElement>();
	let copied = $state(false);

	$effect(() => {
		if (!dialog) return;
		if (url && !dialog.open) {
			copied = false;
			dialog.showModal();
		} else if (!url && dialog.open) {
			dialog.close();
		}
	});

	async function copy() {
		if (!url) return;
		try {
			await navigator.clipboard.writeText(url.href);
			copied = true;
		} catch {
			copied = false;
		}
	}
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="link-sheet-title" onclose={() => url && onDismiss()}>
	{#if url}
		<h2 id="link-sheet-title">This tile wants to open a link</h2>
		<p class="host">{url.host}</p>
		<p class="url" data-testid="link-url">{url.href}</p>
		<div class="actions">
			<button type="button" class="primary" onclick={onOpen}><ArrowSquareOut size={18} aria-hidden="true" /> Open</button>
			<button type="button" onclick={copy}><Copy size={18} aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}</button>
			<button type="button" onclick={onDismiss}>Dismiss</button>
		</div>
	{/if}
</dialog>

<style>
	.sheet {
		width: min(520px, calc(100vw - 2 * var(--space-4)));
		margin: auto auto var(--space-5);
		padding: var(--space-5);
		border: 0;
		border-radius: var(--radius-card);
		background: var(--surface-raised);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
	}
	.sheet::backdrop {
		background: var(--scrim);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 700;
		font-size: 1.3rem;
	}
	.host {
		margin: var(--space-3) 0 var(--space-1);
		font-weight: 700;
	}
	.url {
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--radius-control);
		background: var(--surface-sunken);
		font-family: var(--font-mono);
		font-size: 0.85rem;
		line-height: 1.5;
		overflow-wrap: anywhere;
		max-height: 30vh;
		overflow: auto;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}
	button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: transparent;
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.primary {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
</style>
