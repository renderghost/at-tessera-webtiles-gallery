<script lang="ts">
	import { announcer } from '#lib/util/announce.svelte.js';
</script>

<div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="announcer">{announcer.message}</div>
