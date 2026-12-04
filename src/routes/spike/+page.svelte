<script lang="ts">
	/**
	 * Device spike (plan Task 17): runs one public tile at three scales and reports whether taps and keys
	 * reach each frame, how the app is displayed, and whether sign-in round-trips. For checking on real
	 * devices; see docs/spike-checklist.md.
	 */
	import { onMount } from 'svelte';
	import type { Tile } from '@dasl/tile-loader';
	import { tileSize } from '@dasl/tile-loader/size';
	import { rememberReturn } from '#lib/at/return-to.js';
	import { session, signInErrorMessage } from '#lib/at/session.svelte.js';
	import { config } from '#lib/config.js';
	import {
		browserSupported,
		forgetTile,
		loadTileRecord,
		stateForLoadError,
		stateForTileError,
		type SlotState
	} from '#lib/tiles/runtime.js';
	import Wordmark from '#lib/ui/Wordmark.svelte';

	const URI = 'at://did:plc:izttpdp3l6vss5crelt5kcux/ing.dasl.masl/3mcjwwoqjqs2v';
	const SCALES = [1, 0.6, 1.6];

	interface Probe {
		scale: number;
		status: SlotState;
		width: number;
		height: number;
		/** Times focus moved into this frame: a tap or click reached it. */
		entries: number;
		/** Keys Tessera saw while this frame had focus: should stay 0. */
		leaked: number;
	}

	let probes = $state<Probe[]>(SCALES.map((scale) => ({ scale, status: { kind: 'loading' }, width: 300, height: 300, entries: 0, leaked: 0 })));
	let focused = $state<number | null>(null);
	let parentKeys = $state(0);
	let parentTaps = $state(0);
	let displayMode = $state('…');
	let support = $state<{ label: string; ok: boolean; detail?: string }[]>([]);
	let handle = $state('');
	let signingIn = $state(false);
	let signInError = $state('');
	const frames: (HTMLIFrameElement | undefined)[] = [];
	const slots: HTMLDivElement[] = [];

	function readDisplayMode(): string {
		const modes = ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay'];
		const found = modes.find((m) => matchMedia(`(display-mode: ${m})`).matches);
		if ((navigator as Navigator & { standalone?: boolean }).standalone) return 'standalone (iOS home screen)';
		return found ?? 'browser';
	}

	function frameIndex(el: Element | null): number {
		return el instanceof HTMLIFrameElement ? frames.indexOf(el) : -1;
	}

	function onblur() {
		// Focus leaves the page for a frame when a tap or click lands in it.
		setTimeout(() => {
			const i = frameIndex(document.activeElement);
			if (i >= 0) {
				probes[i].entries += 1;
				focused = i;
			}
		}, 0);
	}

	function onkeydown() {
		const i = frameIndex(document.activeElement);
		if (i >= 0) probes[i].leaked += 1;
		else parentKeys += 1;
	}

	onMount(() => {
		displayMode = readDisplayMode();
		const query = matchMedia('(display-mode: standalone)');
		const onMode = () => (displayMode = readDisplayMode());
		query.addEventListener('change', onMode);
		support = [
			{ label: 'Runs tiles', ok: browserSupported() },
			{ label: 'Secure context', ok: isSecureContext },
			{ label: 'Service worker', ok: 'serviceWorker' in navigator },
			{ label: 'Storage persistence API', ok: !!navigator.storage?.persist },
			{ label: 'Pointer', ok: true, detail: matchMedia('(pointer: coarse)').matches ? 'coarse (touch)' : 'fine' },
			{ label: 'Viewport', ok: true, detail: `${innerWidth}×${innerHeight} @${devicePixelRatio}x` },
			{ label: 'Tiles load from', ok: true, detail: config.loadDomain },
			{ label: 'Browser', ok: true, detail: navigator.userAgent }
		];

		const stop = new AbortController();
		const running: { tile: Tile; key: string; control: { stop(): void } }[] = [];
		if (browserSupported()) {
			SCALES.forEach((_, i) => {
				const key = `spike:${i}`;
				loadTileRecord(URI, key).then(
					(tile) => {
						if (stop.signal.aborted) return void tile.close().catch(() => false);
						const signal = stop.signal;
						tile.addEventListener('load', () => (probes[i].status = { kind: 'live' }), { signal });
						tile.addEventListener('error', (ev) => (probes[i].status = stateForTileError(ev)), { signal });
						tile.addEventListener('stopped', (ev) => (probes[i].status = stateForTileError(ev)), { signal });
						const frame = tile.renderContent();
						frame.title = `Spike tile at ${SCALES[i]}×`;
						Object.assign(frame.style, { display: 'block', border: '0', width: '100%', height: '100%' });
						slots[i].append(frame);
						frames[i] = frame;
						const control = tileSize(tile, frame, {
							width: 'tile',
							limits: { maxWidth: 1000, maxHeight: 1000 },
							apply: (size) => {
								probes[i].width = size.width;
								probes[i].height = size.height;
							}
						});
						running.push({ tile, key, control });
					},
					(error) => {
						if (!stop.signal.aborted) probes[i].status = stateForLoadError(error);
					}
				);
			});
		} else {
			probes.forEach((p) => (p.status = { kind: 'error', reason: 'unsupported', message: 'This browser can’t run tiles.', action: 'none' }));
		}

		return () => {
			stop.abort();
			query.removeEventListener('change', onMode);
			for (const r of running) {
				r.control.stop();
				void r.tile.close().catch(() => false);
				forgetTile(r.key);
			}
		};
	});

	async function testSignIn(e: SubmitEvent) {
		e.preventDefault();
		signInError = '';
		signingIn = true;
		rememberReturn('/spike');
		try {
			await session.signIn(handle.trim());
		} catch (err) {
			signInError = signInErrorMessage(err);
			signingIn = false;
		}
	}
</script>

<svelte:head><title>Device spike · Tessera</title></svelte:head>
<svelte:window {onblur} onfocus={() => (focused = null)} {onkeydown} onpointerdown={() => (parentTaps += 1)} />

<main>
	<header>
		<Wordmark size={26} />
		<h1>Device spike</h1>
	</header>

	<section aria-labelledby="mode-h">
		<h2 id="mode-h">Display</h2>
		<p class="big" data-testid="display-mode">{displayMode}</p>
		<ul class="support">
			{#each support as s (s.label)}
				<li><span class:ok={s.ok} class:bad={!s.ok}>{s.ok ? '✓' : '✗'}</span> {s.label}{#if s.detail}: <code>{s.detail}</code>{/if}</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="input-h">
		<h2 id="input-h">Input</h2>
		<p>
			Tessera itself saw <strong data-testid="parent-taps">{parentTaps}</strong> taps and
			<strong data-testid="parent-keys">{parentKeys}</strong> keys. Focus is in
			<strong data-testid="focused">{focused === null ? 'Tessera' : `frame ${focused + 1} (${SCALES[focused]}×)`}</strong>.
		</p>
		<p class="hint">Tap a square in each tile, then type. A frame’s “keys leaked” should stay at 0: its keys went to the tile.</p>
	</section>

	<div class="probes">
		{#each probes as p, i (p.scale)}
			<section class="probe" aria-labelledby="probe-{i}" data-testid="probe">
				<h2 id="probe-{i}">Frame {i + 1} at {p.scale}×</h2>
				<p class="readout">
					<span data-testid="probe-status">{p.status.kind === 'error' ? p.status.message : p.status.kind}</span> ·
					{Math.round(p.width)}×{Math.round(p.height)} ·
					focus entries <strong data-testid="probe-entries">{p.entries}</strong> ·
					keys leaked <strong data-testid="probe-leaked">{p.leaked}</strong>
					{#if p.entries > 0}<span class="ok"> ✓ input reached the frame</span>{/if}
				</p>
				<div class="box" style:width="{p.width * p.scale}px" style:height="{p.height * p.scale}px">
					<div class="slot" bind:this={slots[i]} style:width="{p.width}px" style:height="{p.height}px" style:transform="scale({p.scale})"></div>
				</div>
			</section>
		{/each}
	</div>

	<section aria-labelledby="signin-h">
		<h2 id="signin-h">Sign-in</h2>
		{#if session.status === 'signed-in'}
			<p class="big ok" data-testid="signin-result">Signed in as @{session.handle ?? session.did}: OAuth works here.</p>
		{:else}
			<form onsubmit={testSignIn}>
				<label for="spike-handle">Your handle</label>
				<input id="spike-handle" bind:value={handle} autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="you.bsky.social" required />
				<button class="btn primary" disabled={signingIn}>{signingIn ? 'Opening sign-in…' : 'Test sign-in'}</button>
			</form>
			{#if signInError}<p role="alert" class="bad">{signInError}</p>{/if}
		{/if}
	</section>
</main>

<style>
	main {
		max-width: 1100px;
		margin: 0 auto;
		padding: calc(var(--safe-top) + var(--space-5)) var(--space-5) calc(var(--safe-bottom) + var(--space-7));
		overflow-y: auto;
		height: 100%;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.6rem;
	}
	h2 {
		margin: var(--space-6) 0 var(--space-2);
		font-size: 1.05rem;
	}
	.big {
		margin: 0;
		font-size: 1.4rem;
		font-weight: 700;
	}
	.support {
		margin: var(--space-3) 0 0;
		padding: 0;
		list-style: none;
		font-size: 0.9rem;
	}
	.support code {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
	.ok {
		color: var(--success);
	}
	.bad {
		color: var(--danger);
	}
	.hint,
	.readout {
		color: var(--muted);
		font-size: 0.9rem;
	}
	.probes {
		display: grid;
		gap: var(--space-4);
	}
	.box {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-card);
		box-shadow: var(--shadow);
		background: var(--surface-raised);
	}
	.slot {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
	}
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	input {
		min-height: var(--target);
		padding: 0 var(--space-3);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--surface-raised);
	}
</style>
