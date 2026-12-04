<script lang="ts">
	import Wordmark from '#lib/ui/Wordmark.svelte';
</script>

<svelte:head><title>Tessera</title></svelte:head>

<main>
	<h1><Wordmark size={40} /></h1>
</main>

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100dvh;
	}
	h1 {
		margin: 0;
	}
</style>
