<script lang="ts">
	/** The gallery's shape while it loads: the rail, the tabs and three slots. */
	interface Props {
		label?: string;
	}
	let { label = 'Loading your gallery' }: Props = $props();
</script>

<div class="skeleton" role="status" aria-busy="true" aria-label={label} data-testid="gallery-skeleton">
	<div class="rail" aria-hidden="true">
		{#each { length: 3 } as _, i (i)}<span class="pill"></span>{/each}
	</div>
	<div class="main" aria-hidden="true">
		<div class="tabs">
			{#each { length: 3 } as _, i (i)}<span class="tab"></span>{/each}
		</div>
		<div class="slots">
			<span class="slot side"></span>
			<span class="slot"></span>
			<span class="slot side"></span>
		</div>
	</div>
</div>

<style>
	.skeleton {
		display: grid;
		grid-template-columns: 72px minmax(0, 1fr);
		height: 100%;
		min-height: 0;
	}
	.rail {
		display: grid;
		align-content: start;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-3) 0;
	}
	.pill {
		width: 48px;
		height: 48px;
		border-radius: 14px;
	}
	.main {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		min-height: 0;
	}
	.tabs {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-2);
	}
	.tab {
		width: 112px;
		height: var(--target);
		border-radius: var(--radius-pill);
	}
	.slots {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-5);
		overflow: hidden;
		padding: var(--space-5);
	}
	.slot {
		flex: none;
		height: min(78%, 640px);
		aspect-ratio: 3 / 4;
		border-radius: var(--radius-card);
	}
	.slot.side {
		height: min(70%, 576px);
		opacity: 0.6;
	}
	.pill,
	.tab,
	.slot {
		background: linear-gradient(100deg, var(--surface-sunken) 30%, color-mix(in srgb, var(--surface-sunken) 55%, var(--surface)) 50%, var(--surface-sunken) 70%);
		background-size: 300% 100%;
		animation: shimmer 1.6s ease-in-out infinite;
	}
	@keyframes shimmer {
		from {
			background-position: 100% 0;
		}
		to {
			background-position: 0 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pill,
		.tab,
		.slot {
			animation: none;
		}
	}
	@media (max-width: 640px) {
		.skeleton {
			grid-template-columns: 1fr;
			grid-template-rows: minmax(0, 1fr) auto;
		}
		.rail {
			order: 2;
			grid-auto-flow: column;
			justify-content: center;
			padding: var(--space-2);
		}
		.pill {
			width: 44px;
			height: 44px;
		}
		.tabs {
			display: none;
		}
		.slots {
			gap: var(--space-3);
			padding: var(--space-3);
		}
	}
</style>
