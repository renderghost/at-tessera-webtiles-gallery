<script lang="ts">
	import '@fontsource-variable/fraunces/soft.css';
	import '@fontsource-variable/hanken-grotesk/index.css';
	import '@fontsource/ibm-plex-mono/400.css';
	import '@fontsource/ibm-plex-mono/500.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { session } from '#lib/at/session.svelte.js';
	import Announcer from '#lib/ui/Announcer.svelte';
	import { useTheme } from '#lib/util/theme.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	useTheme();
	onMount(() => {
		void session.init();
	});
</script>

{@render children()}
<Announcer />
