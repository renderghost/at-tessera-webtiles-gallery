<script lang="ts">
	import { onMount } from 'svelte';
	import { truncateGraphemes } from '#lib/util/graphemes.js';

	interface Props {
		value: string;
		/** The field's accessible name, e.g. "Page name". */
		label: string;
		maxGraphemes?: number;
		/** Called with the trimmed new name, only when it is non-empty and changed; `byKey` when Enter ended it (not a blur). */
		onCommit: (value: string, byKey: boolean) => void;
		/** Escape, an empty name, or no change. */
		onCancel: (byKey: boolean) => void;
	}
	let { value, label, maxGraphemes = 64, onCommit, onCancel }: Props = $props();

	let input: HTMLInputElement;
	let done = false;

	onMount(() => {
		input.value = value;
		input.focus();
		input.select();
	});

	function finish(commit: boolean, byKey: boolean) {
		if (done) return;
		done = true;
		const next = input.value.trim();
		if (commit && next && next !== value) onCommit(next, byKey);
		else onCancel(byKey);
	}

	function oninput() {
		const clipped = truncateGraphemes(input.value, maxGraphemes);
		if (clipped !== input.value) input.value = clipped;
	}

	function onkeydown(e: KeyboardEvent) {
		// Enter and Escape mid-composition belong to the input method (confirming or cancelling a conversion).
		if (e.isComposing || e.keyCode === 229) return;
		if (e.key === 'Enter') finish(true, true);
		else if (e.key === 'Escape') finish(false, true);
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<input
	bind:this={input}
	class="inline-edit"
	type="text"
	aria-label={label}
	autocomplete="off"
	spellcheck="false"
	enterkeyhint="done"
	{oninput}
	{onkeydown}
	onblur={() => finish(true, false)}
/>

<style>
	.inline-edit {
		width: 100%;
		min-height: 40px;
		padding: 0 var(--space-3);
		border: 2px solid var(--accent);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		color: var(--ink);
		font-weight: 600;
		box-shadow: var(--shadow-lift);
		outline: none;
	}
</style>
