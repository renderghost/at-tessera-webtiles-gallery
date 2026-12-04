<script lang="ts">
	import { truncateGraphemes } from '#lib/util/graphemes.js';

	/**
	 * A name that is always editable (edit mode, the Organise sheet): it saves when you press Enter
	 * or leave the field, and Escape puts the saved name back. Unlike InlineEdit it doesn't take focus.
	 */
	interface Props {
		value: string;
		/** The field's accessible name, e.g. "Rename Games". */
		label: string;
		maxGraphemes?: number;
		/** The trimmed new name: only when it is non-empty and changed. */
		onCommit: (value: string) => void;
		onfocus?: () => void;
	}
	let { value, label, maxGraphemes = 64, onCommit, onfocus }: Props = $props();

	let input = $state<HTMLInputElement>();
	/** Typed over and not yet saved or undone. */
	let editing = false;

	// Follow the saved name (a rename refused and rolled back included), except mid-edit.
	$effect(() => {
		const next = value;
		if (input && !editing) input.value = next;
	});

	function commit() {
		if (!input) return;
		editing = false;
		const next = input.value.trim();
		if (next && next !== value) onCommit(next);
		else input.value = value;
	}

	function oninput() {
		if (!input) return;
		editing = true;
		const clipped = truncateGraphemes(input.value, maxGraphemes);
		if (clipped !== input.value) input.value = clipped;
	}

	function onkeydown(e: KeyboardEvent) {
		// Enter and Escape mid-composition belong to the input method (confirming or cancelling a conversion).
		if (!input || e.isComposing || e.keyCode === 229) return;
		if (e.key === 'Enter') commit();
		else if (e.key === 'Escape') {
			editing = false;
			input.value = value;
		} else return;
		// Neither key reaches a dialog behind the field: Enter saves, Escape undoes, nothing closes.
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<input
	bind:this={input}
	class="name-field"
	type="text"
	aria-label={label}
	autocomplete="off"
	spellcheck="false"
	enterkeyhint="done"
	{oninput}
	{onkeydown}
	{onfocus}
	onblur={commit}
/>

<style>
	.name-field {
		width: 100%;
		min-width: 0;
		min-height: var(--target);
		padding: 0 var(--space-2);
		border: 1.5px solid var(--line);
		border-radius: 8px;
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		font-size: 0.92rem;
	}
	.name-field:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-color: transparent;
	}
</style>
