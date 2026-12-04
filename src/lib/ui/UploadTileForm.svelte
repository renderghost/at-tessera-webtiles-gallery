<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import UploadSimple from 'phosphor-svelte/lib/UploadSimple';
	import X from 'phosphor-svelte/lib/X';
	import type { Tile } from '@dasl/tile-loader';
	import { RepoError, type RepoWriter } from '#lib/at/repo.js';
	import { requestIndex } from '#lib/directory/appmosphere.js';
	import type { DirectoryTile } from '#lib/directory/types.js';
	import { findExistingTile, publishTile } from '#lib/tiles/publish.js';
	import { browserSupported, loadTileFromBytes } from '#lib/tiles/runtime.js';
	import { parseTileFile, TileFileError, type ParsedTile } from '#lib/tiles/tilefile.js';
	import { newTid } from '#lib/at/ids.js';
	import Announcer from './Announcer.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';

	/**
	 * Upload .tile (§5.5): pick a file, review what's in it, choose whether it updates a tile you've
	 * published before, confirm that it goes public, then watch each file go up.
	 */
	interface Props {
		repo: RepoWriter;
		handle: string;
		/** Published: add it to the gallery (or go to it, if the gallery has it already); false if that didn't happen. */
		onPublished: (tile: DirectoryTile) => Promise<boolean> | boolean;
		onClose: () => void;
	}
	let { repo, handle, onPublished, onClose }: Props = $props();

	const COPY: Record<TileFileError['kind'], string> = {
		'not-car': 'That isn’t a .tile file.',
		'no-root': 'That tile has no page to open.',
		'missing-block': 'That .tile file is incomplete: some of its files are missing.',
		integrity: 'That .tile file is damaged: its contents don’t match their fingerprints.',
		'no-name': 'That tile has no name.'
	};

	const id = $props.id();
	let dialog: HTMLDialogElement;
	let confirm = $state<ConfirmDialog>();
	let picker = $state<HTMLInputElement>();
	let frameSlot = $state<HTMLDivElement>();
	let doneButton = $state<HTMLButtonElement>();

	type Existing = { rkey: string; cid: string; name: string };
	type Step =
		| { kind: 'pick'; error?: string }
		| { kind: 'review'; file: string; parsed: ParsedTile; bytes: ArrayBuffer }
		| { kind: 'publishing'; file: string; parsed: ParsedTile; bytes: ArrayBuffer }
		| { kind: 'failed'; file: string; parsed: ParsedTile; bytes: ArrayBuffer; message: string }
		| { kind: 'published'; file: string; parsed: ParsedTile; bytes: ArrayBuffer };
	// Raw: the parsed file is compared by identity, and only ever replaced whole.
	let step = $state.raw<Step>({ kind: 'pick' });
	let existing = $state<Existing | null | 'checking'>(null);
	let mode = $state<'update' | 'new'>('update');
	let preview = $state<'loading' | 'live' | 'failed'>('loading');
	let iconUrl = $state<string | undefined>();
	let dragging = $state(false);

	// One row per distinct file, in upload order.
	let files = $state<{ path: string; state: 'waiting' | 'sending' | 'sent' }[]>([]);
	const done = $derived(files.filter((f) => f.state === 'sent').length);

	const parsed = $derived(step.kind === 'pick' ? null : step.parsed);
	// The preview keys on the file's bytes, so moving from review to publishing doesn't restart it.
	const source = $derived(step.kind === 'pick' ? null : step.bytes);
	const sourceName = $derived(step.kind === 'pick' ? '' : step.file);
	const name = $derived(parsed?.manifest.name ?? '');
	const fileCount = $derived(parsed?.resources.size ?? 0);
	const sizing = $derived(parsed?.manifest.sizing);

	onMount(() => {
		dialog.showModal();
		picker?.focus();
		return () => iconUrl && URL.revokeObjectURL(iconUrl);
	});

	function sizeLabel(bytes: number): string {
		if (bytes < 1024) return `${bytes} bytes`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}

	function sizingLabel(s: typeof sizing): string {
		if (s?.width && s?.height) return `${s.width} × ${s.height}`;
		if (s?.width) return `${s.width} wide`;
		if (s?.height) return `${s.height} tall`;
		return 'Fits the space it’s given';
	}

	async function choose(file: File | undefined) {
		if (!file) return;
		const bytes = await file.arrayBuffer();
		let next: ParsedTile;
		try {
			next = parseTileFile(new Uint8Array(bytes));
		} catch (err) {
			step = { kind: 'pick', error: err instanceof TileFileError ? COPY[err.kind] : COPY['not-car'] };
			return;
		}
		if (iconUrl) URL.revokeObjectURL(iconUrl);
		const icon = next.manifest.icons?.map((i) => next.resources.get(i.src)).find(Boolean);
		iconUrl = icon ? URL.createObjectURL(new Blob([icon.bytes.slice()], { type: icon.headers['content-type'] ?? '' })) : undefined;
		step = { kind: 'review', file: file.name, parsed: next, bytes };
		existing = 'checking';
		mode = 'update';
		findExistingTile(repo, next).then(
			(hit) => step.kind !== 'pick' && step.parsed === next && (existing = hit),
			() => step.kind !== 'pick' && step.parsed === next && (existing = null)
		);
	}

	// The live preview, run from the file's own bytes.
	$effect(() => {
		const bytes = source;
		const file = sourceName;
		const slot = frameSlot;
		if (!bytes || !slot) return;
		preview = 'loading';
		if (!browserSupported()) {
			preview = 'failed';
			return;
		}
		let running: Tile | null = null;
		let stopped = false;
		loadTileFromBytes(bytes.slice(0), file).then(
			(t) => {
				if (stopped) return void t.close().catch(() => false);
				running = t;
				t.addEventListener('load', () => (preview = 'live'));
				t.addEventListener('error', () => (preview = 'failed'));
				const el = t.renderContent();
				el.title = `Preview of ${untrack(() => name)}`;
				Object.assign(el.style, { display: 'block', border: '0', width: '100%', height: '100%' });
				slot.replaceChildren(el);
			},
			() => !stopped && (preview = 'failed')
		);
		return () => {
			stopped = true;
			slot.replaceChildren();
			void running?.close().catch(() => false);
		};
	});

	function failure(err: unknown, path: string | undefined): string {
		if (err instanceof RepoError) {
			if (/BlobTooLarge|PayloadTooLarge/i.test(err.message) || err.status === 413) return `${path ?? 'A file'} is larger than your server accepts.`;
			if (err.kind === 'auth') return 'Your session has ended. Sign in again, then try again.';
			if (err.kind === 'network') return 'We couldn’t reach your server. Check your connection and try again.';
			if (err.kind === 'rate-limited') return 'Your server is busy. Wait a moment and try again.';
		}
		if (err instanceof Error && /does not match/.test(err.message)) return `Your server stored ${path ?? 'a file'} differently from what was sent.`;
		return 'Something went wrong while publishing. Try again.';
	}

	async function publish() {
		if (step.kind !== 'review' && step.kind !== 'failed') return;
		const { parsed: tile, file, bytes } = step;
		if (!(await confirm?.open())) return;

		const update = existing && existing !== 'checking' && mode === 'update' ? existing : null;
		const seen = new Set<string>();
		files = [];
		for (const [path, r] of tile.resources) if (!seen.has(r.cid) && seen.add(r.cid)) files.push({ path, state: 'waiting' });
		step = { kind: 'publishing', file, parsed: tile, bytes };
		let current: string | undefined;
		const now = new Date().toISOString();
		const rkey = update?.rkey ?? newTid();
		try {
			const out = await publishTile(repo, tile, {
				rkey,
				prev: update?.cid,
				now,
				onProgress: ({ done, path }) => {
					current = path;
					files = files.map((f, i) => ({ ...f, state: i < done ? 'sent' : f.path === path ? 'sending' : f.state }));
				}
			});
			void requestIndex(repo.did).catch(() => undefined);
			const m = tile.manifest;
			const added = await onPublished({
				uri: out.uri,
				did: repo.did,
				rkey,
				handle,
				name: m.name ?? 'Untitled tile',
				description: m.description,
				categories: m.categories ?? [],
				screenshots: [],
				sizing: m.sizing,
				themeColor: m.theme_color,
				backgroundColor: m.background_color,
				likeCount: 0,
				createdAt: now,
				manifestCid: out.cid,
				author: { did: repo.did, handle }
			});
			// Still here: it's published, but the gallery didn't take it.
			if (!added) {
				step = { kind: 'published', file, parsed: tile, bytes };
				queueMicrotask(() => doneButton?.focus());
			}
		} catch (err) {
			step = { kind: 'failed', file, parsed: tile, bytes, message: failure(err, current) };
		}
	}

	function again() {
		step = { kind: 'pick' };
		existing = null;
		files = [];
		queueMicrotask(() => picker?.focus());
	}
</script>

<dialog bind:this={dialog} class="form-sheet" aria-labelledby="{id}-title" onclose={onClose}>
	<header>
		<h2 id="{id}-title">Upload a .tile</h2>
		<button type="button" class="btn quiet close" aria-label="Close" disabled={step.kind === 'publishing'} onclick={() => dialog.close()}><X size={22} aria-hidden="true" /></button>
	</header>

	{#if step.kind === 'pick'}
		<div
			class="drop"
			class:dragging
			role="presentation"
			ondragover={(e) => {
				e.preventDefault();
				dragging = true;
			}}
			ondragleave={() => (dragging = false)}
			ondrop={(e) => {
				e.preventDefault();
				dragging = false;
				void choose(e.dataTransfer?.files[0]);
			}}
		>
			<UploadSimple size={32} aria-hidden="true" />
			<label for="{id}-file" class="btn primary">Choose a .tile file</label>
			<input
				bind:this={picker}
				id="{id}-file"
				class="visually-hidden"
				type="file"
				accept=".tile"
				aria-describedby="{id}-pick-hint {id}-pick-error"
				onchange={(e) => void choose(e.currentTarget.files?.[0])}
			/>
			<p id="{id}-pick-hint" class="hint">or drop one here. It’s checked on this device before anything is sent.</p>
			<p id="{id}-pick-error" class="error" role={step.error ? 'alert' : undefined}>{step.error ?? ''}</p>
		</div>
	{:else}
		<div class="review">
			<div class="preview" data-testid="upload-preview" data-state={preview}>
				<div class="frame-slot" bind:this={frameSlot}></div>
				{#if preview === 'loading'}<p class="overlay"><span class="spinner" aria-hidden="true"></span> Starting preview…</p>{/if}
				{#if preview === 'failed'}<p class="overlay">No preview in this browser.</p>{/if}
			</div>
			<div class="facts">
				<h3>
					{#if iconUrl}<img src={iconUrl} alt="" width="40" height="40" />{/if}
					<span>{name}</span>
				</h3>
				{#if parsed?.manifest.description}<p class="description">{parsed.manifest.description}</p>{/if}
				<dl>
					<dt>Shape</dt>
					<dd>{sizingLabel(sizing)}</dd>
					<dt>Contents</dt>
					<dd>{fileCount} {fileCount === 1 ? 'file' : 'files'}, {sizeLabel(parsed?.totalSize ?? 0)}</dd>
					<dt>From</dt>
					<dd class="file">{step.file}</dd>
				</dl>
			</div>
		</div>

		{#if step.kind === 'review' || step.kind === 'failed'}
			{#if existing === 'checking'}
				<p class="status"><span class="spinner" aria-hidden="true"></span> Checking your tiles…</p>
			{:else if existing}
				<fieldset class="choice">
					<legend>You’ve published this tile before</legend>
					<label>
						<input type="radio" name="{id}-mode" value="update" bind:group={mode} />
						<span><strong>Update it</strong><span class="hint">Galleries with “{existing.name}” get this version.</span></span>
					</label>
					<label>
						<input type="radio" name="{id}-mode" value="new" bind:group={mode} />
						<span><strong>Publish as new</strong><span class="hint">A separate tile; “{existing.name}” stays as it is.</span></span>
					</label>
				</fieldset>
			{/if}
			{#if step.kind === 'failed'}<p class="error" role="alert">{step.message}</p>{/if}
			<footer>
				<button type="button" class="btn secondary" onclick={again}>Choose another file</button>
				<button type="button" class="btn primary" disabled={existing === 'checking'} onclick={publish}>
					{step.kind === 'failed' ? 'Try again' : 'Publish…'}
				</button>
			</footer>
		{:else}
			<section class="progress" aria-labelledby="{id}-progress">
				<h3 id="{id}-progress">Publishing {name}</h3>
				<progress max={files.length} value={done} aria-label="Files sent">{done} of {files.length}</progress>
				<ol class="files" data-testid="upload-progress">
					{#each files as f (f.path)}
						<li data-state={f.state}>
							<span class="path">{f.path}</span>
							<span class="state">{f.state === 'sent' ? 'Sent' : f.state === 'sending' ? 'Sending…' : 'Waiting'}</span>
						</li>
					{/each}
				</ol>
			</section>
		{/if}
	{/if}

	<ConfirmDialog
		bind:this={confirm}
		title="Publish ‘{name}’ publicly to @{handle}?"
		body="Anyone will be able to see and run it, and it will be listed on appmosphe.re."
		confirmLabel="Publish"
	/>
	<Announcer scoped />
</dialog>

<style>
	.drop {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		margin: var(--space-5);
		padding: var(--space-6) var(--space-5);
		border: 2px dashed var(--line);
		border-radius: var(--radius-card);
		color: var(--muted);
		text-align: center;
		transition: border-color var(--dur-quick), background var(--dur-quick);
	}
	.drop.dragging {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.drop label {
		cursor: pointer;
	}
	.drop:has(input:focus-visible) label {
		outline: 3px solid var(--accent);
		outline-offset: 2px;
	}
	.review {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-4);
		padding: var(--space-5) var(--space-5) var(--space-3);
	}
	.preview {
		position: relative;
		aspect-ratio: 3 / 4;
		overflow: hidden;
		border-radius: var(--radius-control);
		background: var(--surface-sunken);
	}
	.frame-slot {
		position: absolute;
		inset: 0;
	}
	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-3);
		color: var(--muted);
		font-size: 0.85rem;
		text-align: center;
	}
	.facts {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		min-width: 0;
	}
	h3 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.35rem;
		overflow-wrap: anywhere;
	}
	h3 img {
		flex: none;
		border-radius: 10px;
	}
	.description {
		margin: 0;
	}
	dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--space-1) var(--space-3);
		margin: var(--space-2) 0 0;
		font-size: 0.9rem;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
	}
	.file {
		font-family: var(--font-mono);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.status {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		padding: 0 var(--space-5);
		color: var(--muted);
	}
	.choice {
		display: grid;
		gap: var(--space-2);
		margin: 0 var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1.5px solid var(--line);
		border-radius: var(--radius-control);
	}
	legend {
		padding: 0 var(--space-1);
		font-weight: 600;
	}
	.choice label {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: var(--target);
		padding-block: var(--space-1);
		cursor: pointer;
	}
	.choice input {
		width: 20px;
		height: 20px;
		margin: 2px 0 0;
		accent-color: var(--accent);
	}
	.choice label > span {
		display: grid;
		gap: 2px;
	}
	.review ~ .error,
	.review ~ .choice + .error {
		padding: var(--space-3) var(--space-5) 0;
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-5) var(--space-5);
	}
	.progress {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-5) var(--space-5);
	}
	.progress h3 {
		font-size: 1.05rem;
	}
	progress {
		width: 100%;
		height: 8px;
		accent-color: var(--accent);
	}
	.files {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.9rem;
	}
	.files li {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.path {
		font-family: var(--font-mono);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.files li[data-state='waiting'] .state {
		color: var(--muted);
	}
	.files li[data-state='sent'] .state {
		color: var(--success);
	}
	@media (max-width: 520px) {
		.review {
			grid-template-columns: 1fr;
		}
		.preview {
			aspect-ratio: 4 / 3;
		}
	}
</style>
