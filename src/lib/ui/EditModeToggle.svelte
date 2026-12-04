<script lang="ts">
	/** Edit mode (§5.4): handles, name fields and remove buttons on every tab and rail item. Wide screens only. */
	let { editing = $bindable(false) }: { editing?: boolean } = $props();
</script>

<button type="button" class="header-btn edit-toggle" class:on={editing} onclick={() => (editing = !editing)}>
	{editing ? 'Done' : 'Edit'}
</button>

<style>
	.edit-toggle.on {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--paper);
	}
	/* Phones have no tab strip or side rail to edit: Organise does it all there. */
	@media (max-width: 640px) {
		.header-btn.edit-toggle {
			display: none;
		}
	}
</style>
