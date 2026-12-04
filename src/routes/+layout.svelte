<script lang="ts">
	import '@fontsource-variable/fraunces/soft.css';
	import '@fontsource-variable/hanken-grotesk/index.css';
	import '@fontsource/ibm-plex-mono/400.css';
	import '@fontsource/ibm-plex-mono/500.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { dev } from '$app/env';
	import { session } from '#lib/at/session.svelte.js';
	import Announcer from '#lib/ui/Announcer.svelte';
	import { useTheme } from '#lib/util/theme.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/**
	 * Test builds keep the worker out unless a test asks for it: it would answer requests the mock
	 * network should see. (Tiles' own worker, on their loading server, isn't affected.)
	 */
	function wantsWorker(): boolean {
		if (import.meta.env.PUBLIC_E2E !== '1') return true;
		try {
			return localStorage.getItem('tessera:test-worker') === '1';
		} catch {
			return false;
		}
	}
	useTheme();
	onMount(() => {
		void session.init();
		// The offline shell (§10). Not in development, where it would keep serving stale code.
		if (!dev && 'serviceWorker' in navigator && wantsWorker()) navigator.serviceWorker.register('/service-worker.js', { type: 'module' }).catch(() => undefined);
	});
</script>

{@render children()}
<Announcer />
