<script lang="ts">
	import { removeTile } from '#lib/gallery/ops.js';
	import type { GalleryStore } from '#lib/gallery/store.svelte.js';
	import type { StageItem } from '#lib/tiles/stage-controller.svelte.js';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Stage from './Stage.svelte';

	interface Props {
		store: GalleryStore;
		editable: boolean;
		initialPage?: string;
		onOpenDirectory: () => void;
	}
	let { store, editable, initialPage, onOpenDirectory }: Props = $props();

	let pageRkey = $state<string | undefined>(undefined);
	const page = $derived(
		store.gallery.pages.find((p) => p.rkey === (pageRkey ?? initialPage)) ?? store.gallery.pages[0]
	);
	const items = $derived<StageItem[]>(
		(page?.tiles ?? []).map((t) => ({ key: t.id, uri: t.uri, name: t.label ?? '', emoji: t.emoji, preview: null }))
	);

	let removing = $state<StageItem | null>(null);
	let confirmRemove = $state<ConfirmDialog>();

	async function remove(item: StageItem) {
		if (!page || !confirmRemove) return;
		removing = item;
		const ok = await confirmRemove.open();
		const target = page;
		removing = null;
		if (ok) await store.apply(removeTile(target.rkey, item.key));
	}
</script>

{#if page}
	<Stage
		{items}
		{editable}
		pageKey={page.rkey}
		pageName={page.name}
		plusHint={items.length === 0 ? 'Add your first tile' : undefined}
		onAdd={onOpenDirectory}
		onRemove={editable ? remove : undefined}
	/>
{/if}

<ConfirmDialog
	bind:this={confirmRemove}
	title="Remove ‘{removing?.name || 'this tile'}’ from {page?.name ?? 'this page'}?"
	body="It stays published; it just leaves this page."
	confirmLabel="Remove"
	danger
/>
