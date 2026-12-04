<script lang="ts">
	interface Props {
		title: string;
		body?: string;
		confirmLabel: string;
		cancelLabel?: string;
		danger?: boolean;
	}
	let { title, body, confirmLabel, cancelLabel = 'Cancel', danger = false }: Props = $props();

	let dialog: HTMLDialogElement;
	let resolver: ((ok: boolean) => void) | null = null;
	let opener: Element | null = null;
	const id = `confirm-${Math.random().toString(36).slice(2, 8)}`;

	/** Shows the dialogue; resolves true only when the user confirms. */
	export function open(): Promise<boolean> {
		resolver?.(false);
		opener = document.activeElement;
		dialog.returnValue = '';
		dialog.showModal();
		return new Promise((resolve) => (resolver = resolve));
	}

	function onclose() {
		const ok = dialog.returnValue === 'confirm';
		resolver?.(ok);
		resolver = null;
		if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
		opener = null;
	}
</script>

<dialog bind:this={dialog} {onclose} aria-labelledby="{id}-title" aria-describedby={body ? `${id}-body` : undefined}>
	<form method="dialog">
		<h2 id="{id}-title">{title}</h2>
		{#if body}<p id="{id}-body">{body}</p>{/if}
		<div class="actions">
			<button value="cancel" class="secondary">{cancelLabel}</button>
			<button value="confirm" class:danger class="primary">{confirmLabel}</button>
		</div>
	</form>
</dialog>

<style>
	dialog {
		width: min(400px, calc(100vw - 2 * var(--space-4)));
		padding: var(--space-5);
		border: 0;
		border-radius: var(--radius-card);
		background: var(--surface-raised);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	h2 {
		margin: 0 0 var(--space-2);
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 700;
		font-size: 1.35rem;
		letter-spacing: -0.01em;
	}
	p {
		margin: 0;
		color: var(--muted);
		line-height: 1.45;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-5);
	}
	button {
		min-height: var(--target);
		padding: 0 var(--space-4);
		border-radius: var(--radius-control);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.secondary {
		border: 1.5px solid var(--line);
		background: transparent;
		color: var(--ink);
	}
	.primary {
		border: 0;
		background: var(--accent);
		color: var(--accent-ink);
	}
	.primary.danger {
		background: var(--danger);
		color: var(--danger-ink);
	}
</style>
