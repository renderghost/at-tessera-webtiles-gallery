<script lang="ts">
	import PublicGallery from '#lib/ui/PublicGallery.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
</script>

{#key params.actor}
	<PublicGallery actorParam={String(params.actor)} pageRkey={params.page} />
{/key}
