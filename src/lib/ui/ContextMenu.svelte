<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface MenuItem {
		label: string;
		icon?: Component<{ size?: number | string; 'aria-hidden'?: 'true' }>;
		/** A character in the icon's place (a page's emoji or initial). */
		glyph?: string;
		danger?: boolean;
		/** Shown but refused, with `note` saying why (e.g. "Already there"). */
		disabled?: boolean;
		note?: string;
		/** One of a set of choices (a menuitemradio): whether it's the chosen one. */
		checked?: boolean;
		/** Starts a new group: a rule above it. */
		divided?: boolean;
		action: () => void;
	}
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Check from 'phosphor-svelte/lib/Check';

	interface Props {
		items: MenuItem[];
		/** What the menu is for, e.g. "Games page". */
		label: string;
		/** Where it opened: the pointer, or the element it belongs to. */
		x: number;
		y: number;
		/** Closes the menu; `restoreFocus` is false when an item takes focus elsewhere. */
		onClose: (restoreFocus: boolean) => void;
	}
	let { items, label, x, y, onClose }: Props = $props();

	const MARGIN = 8;
	let menu = $state<HTMLDivElement>();
	let buttons = $state<HTMLButtonElement[]>([]);
	let active = $state(0);
	let left = $state(0);
	let top = $state(0);
	let placed = $state(false);

	onMount(async () => {
		left = x;
		top = y;
		await tick();
		if (menu) {
			const { width, height } = menu.getBoundingClientRect();
			left = Math.max(MARGIN, Math.min(x, innerWidth - width - MARGIN));
			top = y + height + MARGIN > innerHeight ? Math.max(MARGIN, y - height) : y;
		}
		placed = true;
		buttons[0]?.focus();
	});

	function focusItem(i: number) {
		active = (i + items.length) % items.length;
		buttons[active]?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		switch (e.key) {
			case 'ArrowDown':
				focusItem(active + 1);
				break;
			case 'ArrowUp':
				focusItem(active - 1);
				break;
			case 'Home':
				focusItem(0);
				break;
			case 'End':
				focusItem(items.length - 1);
				break;
			case 'Escape':
			case 'Tab':
				onClose(true);
				break;
			default:
				return;
		}
		e.preventDefault();
		e.stopPropagation();
	}

	function choose(item: MenuItem) {
		if (item.disabled) return;
		onClose(true);
		item.action();
	}
</script>

<div
	class="layer"
	role="presentation"
	onpointerdown={(e) => {
		if (!menu?.contains(e.target as Node)) onClose(true);
	}}
	oncontextmenu={(e) => e.preventDefault()}
>
	<div bind:this={menu} class="menu" class:placed role="menu" aria-label={label} tabindex="-1" style:left="{left}px" style:top="{top}px" {onkeydown}>
		{#each items as item, i (i)}
			<button
				bind:this={buttons[i]}
				type="button"
				role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
				aria-checked={item.checked === undefined ? undefined : item.checked}
				class:danger={item.danger}
				class:divided={item.divided}
				aria-disabled={item.disabled ? 'true' : undefined}
				tabindex={i === active ? 0 : -1}
				onfocus={() => (active = i)}
				onclick={() => choose(item)}
			>
				{#if item.checked !== undefined}<span class="check" aria-hidden="true">{#if item.checked}<Check size={16} weight="bold" />{/if}</span>{/if}
				{#if item.icon}<item.icon size={18} aria-hidden="true" />{:else if item.glyph}<span class="glyph" aria-hidden="true">{item.glyph}</span>{/if}
				{item.label}
				{#if item.note}<span class="note">{item.note}</span>{/if}
			</button>
		{/each}
	</div>
</div>

<style>
	.layer {
		position: fixed;
		inset: 0;
		z-index: 50;
	}
	.menu {
		position: fixed;
		min-width: 180px;
		padding: var(--space-1);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
		box-shadow: var(--shadow-lift);
		outline: 1px solid color-mix(in srgb, var(--ink) 10%, transparent);
		opacity: 0;
		transform: scale(0.96);
		transform-origin: top left;
		transition:
			opacity var(--dur-quick) ease,
			transform var(--dur-quick) var(--ease-settle);
	}
	.menu.placed {
		opacity: 1;
		transform: none;
	}
	.menu:focus {
		outline: none;
	}
	button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: 8px;
		background: none;
		text-align: left;
		font-weight: 500;
	}
	button:hover,
	button:focus-visible {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
		outline: none;
	}
	button.danger {
		color: var(--danger);
	}
	button.divided {
		position: relative;
		margin-top: var(--space-2);
	}
	button.divided::before {
		content: '';
		position: absolute;
		top: calc(-1 * var(--space-1) - 0.5px);
		left: var(--space-2);
		right: var(--space-2);
		border-top: 1px solid var(--line);
	}
	.check {
		display: inline-grid;
		place-items: center;
		width: 18px;
		color: var(--accent);
	}
	button[aria-disabled='true'] {
		color: var(--muted);
		cursor: default;
	}
	.glyph {
		display: inline-grid;
		place-items: center;
		width: 18px;
		font-weight: 700;
	}
	.note {
		margin-left: auto;
		padding-left: var(--space-3);
		font-size: 0.8rem;
		font-weight: 400;
		color: var(--muted);
	}
	@media (pointer: coarse) {
		button {
			min-height: var(--target);
		}
	}
</style>
