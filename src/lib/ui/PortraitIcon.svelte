<script lang="ts">
	/** A 3:4 card, in the icons' own style (Phosphor's 256 grid, a 16-unit line). */
	let { size = 20 }: { size?: number | string; 'aria-hidden'?: 'true' } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" aria-hidden="true">
	<rect x="62" y="40" width="132" height="176" rx="12" />
</svg>
