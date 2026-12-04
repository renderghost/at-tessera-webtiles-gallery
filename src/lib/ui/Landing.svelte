<script lang="ts">
	import Mark from './Mark.svelte';
	import SignInForm from './SignInForm.svelte';
</script>

<section class="landing">
	<Mark size={56} />
	<h1>Your gallery of web tiles</h1>
	<p class="lede">Collect web tiles from across the Atmosphere into pages of your own.</p>
	<SignInForm />
	<div class="browse">
		<span>Or just look around:</span>
		<a href="/directory" class="browse-link">Browse tiles</a>
	</div>
</section>

<style>
	.landing {
		display: grid;
		gap: var(--space-4);
		width: min(440px, 100%);
		margin: 0 auto;
		padding: clamp(var(--space-5), 8vh, var(--space-7)) var(--space-4) var(--space-6);
	}
	h1 {
		margin: var(--space-2) 0 0;
		font-family: var(--font-display);
		font-variation-settings: 'SOFT' 100;
		font-weight: 800;
		letter-spacing: -0.02em;
		font-size: clamp(2rem, 6vw, 2.6rem);
		line-height: 1.05;
	}
	.lede {
		margin: 0 0 var(--space-2);
		color: var(--muted);
		font-size: 1.1rem;
		line-height: 1.45;
	}
	.browse {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--line);
		color: var(--muted);
	}
	.browse-link {
		display: inline-grid;
		place-items: center;
		min-height: var(--target);
		padding: 0 var(--space-4);
		border: 1.5px solid var(--ink);
		border-radius: var(--radius-pill);
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
	}
	.browse-link:hover {
		background: var(--ink);
		color: var(--paper);
	}
</style>
