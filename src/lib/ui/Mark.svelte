<script lang="ts">
	/** Four glazed tesserae in a slightly irregular 2×2 cluster. */
	let { size = 28, title }: { size?: number; title?: string } = $props();
</script>

<svg
	class="mark"
	width={size}
	height={size}
	viewBox="0 0 32 32"
	role={title ? 'img' : undefined}
	aria-hidden={title ? undefined : 'true'}
	aria-label={title}
>
	<rect x="2" y="2.4" width="13.2" height="12.8" rx="3.6" fill="#1E3FCF" transform="rotate(-2 8.6 8.8)" />
	<rect x="16.8" y="2" width="13.2" height="13.4" rx="3.6" fill="#D9A441" transform="rotate(1.5 23.4 8.7)" />
	<rect x="2.4" y="16.6" width="12.6" height="13.4" rx="3.6" fill="#3E8E6E" transform="rotate(1.2 8.7 23.3)" />
	<rect x="16.4" y="17" width="13.6" height="13" rx="3.6" fill="#C4553A" transform="rotate(-1.8 23.2 23.5)" />
</svg>

<style>
	.mark {
		display: block;
		flex: none;
	}
</style>
