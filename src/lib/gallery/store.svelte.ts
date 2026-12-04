/**
 * The gallery as the UI sees it, kept in step with the repo.
 *
 * Edits apply to the view at once (optimistic) and are written one at a time against
 * `#confirmed`, the last state known to be in the repo. A write that conflicts is
 * reapplied once to a fresh copy; anything that still fails is rolled back, and the
 * view is rebuilt from the confirmed state plus the edits still waiting.
 */
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { NSID_GALLERY, NSID_PAGE, newTid as makeTid } from '../at/ids';
import { RepoError, type RecordOf, type RepoReader, type RepoWrite, type RepoWriter } from '../at/repo';
import { online } from '../util/online.svelte';
import { diffWrites, GALLERY_RKEY, writeStrategy } from './diff';
import { buildGallery, emptyGallery, type Gallery, type PageInput } from './model';
import { touch, type GalleryOp } from './ops';
import { validateGallery, validatePage, type GalleryRecord, type PageRecord } from './schema';

export type SaveState = 'idle' | 'saving' | 'error';

export interface GalleryNotice {
	kind: 'conflict-reloaded' | 'save-failed' | 'auth-expired' | 'offline' | 'unreachable';
	message: string;
}

export interface GalleryCache {
	get<T>(key: string): Promise<T | undefined>;
	set(key: string, value: unknown): Promise<void>;
}

export interface GalleryStoreOptions {
	reader: RepoReader;
	writer?: RepoWriter;
	confirmFirstWrite: () => Promise<boolean>;
	onAuthExpired?: () => void;
	now?: () => string;
	newTid?: () => string;
	cache?: GalleryCache;
	isOnline?: () => boolean;
	/** Runs `fn` after `ms` (tests pass their own clock). */
	schedule?: (fn: () => void, ms: number) => void;
}

/** Waits before each new try at a gallery that wouldn't load while online; the last repeats. */
const RETRY_MS = [2000, 5000, 15000, 30000, 60000];

export const NOTICES = {
	conflict: { kind: 'conflict-reloaded', message: 'Changed on another device. We’ve reloaded your gallery.' },
	saveFailed: { kind: 'save-failed', message: 'Couldn’t save. Check your connection and try again.' },
	authExpired: { kind: 'auth-expired', message: 'Your session has ended. Sign in again to keep editing.' },
	offlineEdit: { kind: 'offline', message: 'You’re offline. Changes can’t be saved right now.' },
	offlineLoad: { kind: 'offline', message: 'You’re offline. Showing your last saved gallery.' },
	unreachableLoad: { kind: 'unreachable', message: 'Couldn’t reach your server. Showing your last saved gallery, and trying again.' }
} as const satisfies Record<string, GalleryNotice>;

const idbCache: GalleryCache = {
	get: (key) => idbGet(key),
	set: (key, value) => idbSet(key, value)
};

interface Pending {
	op: GalleryOp;
}

export class GalleryStore {
	gallery = $state.raw<Gallery>() as Gallery;
	readOnly = $state(true);
	saveState = $state<SaveState>('idle');
	notice = $state<GalleryNotice | null>(null);
	loading = $state(true);
	loadError = $state<string | null>(null);

	#reader: RepoReader;
	#writer: RepoWriter | undefined;
	#confirmFirstWrite: () => Promise<boolean>;
	#onAuthExpired: (() => void) | undefined;
	#now: () => string;
	#newTid: () => string;
	#cache: GalleryCache;
	#isOnline: () => boolean;
	#schedule: (fn: () => void, ms: number) => void;
	#tries = 0;
	#retrying = false;
	#disposed = false;

	#confirmed: Gallery;
	#pending: Pending[] = [];
	#queue: Promise<unknown> = Promise.resolve();
	#expired = false;
	#approved = false;
	#asking: Promise<boolean> | null = null;

	constructor(opts: GalleryStoreOptions) {
		this.#reader = opts.reader;
		this.#writer = opts.writer;
		this.#confirmFirstWrite = opts.confirmFirstWrite;
		this.#onAuthExpired = opts.onAuthExpired;
		this.#now = opts.now ?? (() => new Date().toISOString());
		this.#newTid = opts.newTid ?? makeTid;
		this.#cache = opts.cache ?? idbCache;
		this.#isOnline = opts.isOnline ?? (() => online.current);
		this.#schedule = opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
		this.#confirmed = emptyGallery(this.#reader.did, this.#newTid(), this.#now());
		this.gallery = this.#confirmed;
	}

	get did(): string {
		return this.#reader.did;
	}

	get #cacheKey(): string {
		return `tessera:gallery:${this.#reader.did}`;
	}

	/** Fetches the gallery. `quiet` keeps what's shown on screen while it asks (coming back online). */
	async load(opts: { quiet?: boolean } = {}): Promise<void> {
		if (!opts.quiet) this.loading = true;
		try {
			const remote = await this.#fetchRemote();
			this.#confirmed = remote;
			this.#pending = [];
			this.gallery = remote;
			this.readOnly = !this.#writer || this.#expired;
			this.loadError = null;
			this.#tries = 0;
			if (this.notice?.kind === 'offline' || this.notice?.kind === 'unreachable') this.notice = null;
			void this.#cache.set(this.#cacheKey, remote).catch(() => {});
		} catch (err) {
			const kind = err instanceof RepoError ? err.kind : 'unknown';
			// A session that has ended is not a gallery that failed: say so, and show the last copy (§8).
			if (kind === 'auth') this.#expire();
			const cached = await this.#cache.get<Gallery>(this.#cacheKey).catch(() => undefined);
			this.readOnly = true;
			if (cached) {
				this.#confirmed = cached;
				this.gallery = cached;
				if (kind !== 'auth') this.notice = this.#isOnline() ? NOTICES.unreachableLoad : NOTICES.offlineLoad;
			} else {
				this.loadError =
					kind === 'auth'
						? 'Your session has ended. Sign in again to see your gallery.'
						: kind === 'network'
							? 'You’re offline, and this gallery hasn’t been saved on this device yet.'
							: 'We couldn’t load this gallery.';
			}
			// Online but unanswered (a server blip, a network still waking up): try again, waiting longer
			// each time. Offline, coming back online reloads instead (the home layout).
			if (kind !== 'auth' && this.#isOnline()) this.#retry();
		} finally {
			this.loading = false;
		}
	}

	#retry(): void {
		if (this.#retrying) return;
		this.#retrying = true;
		const ms = RETRY_MS[Math.min(this.#tries++, RETRY_MS.length - 1)];
		this.#schedule(() => {
			this.#retrying = false;
			if (!this.#disposed) void this.load({ quiet: true });
		}, ms);
	}

	/** Stops any further tries: the store has been replaced (another account, or signed out). */
	dispose(): void {
		this.#disposed = true;
	}

	dismissNotice(): void {
		this.notice = null;
	}

	/** Applies an edit. Resolves true once it is saved (or needed no save), false if it was refused or rolled back. */
	async apply(op: GalleryOp): Promise<boolean> {
		if (!this.#writer) return false;
		if (this.readOnly || this.#expired) {
			this.notice = this.#expired ? NOTICES.authExpired : NOTICES.offlineEdit;
			return false;
		}
		if (!this.#isOnline()) {
			this.notice = NOTICES.offlineEdit;
			return false;
		}
		if (op(this.gallery) === this.gallery) return true;

		if (!this.gallery.persisted && !this.#approved) {
			const view = this.gallery;
			const writes = diffWrites(view, op(view), this.#now());
			if (writes.length > 0) {
				this.#asking ??= this.#confirmFirstWrite().finally(() => (this.#asking = null));
				if (!(await this.#asking)) return false;
				this.#approved = true;
			}
		}

		const entry: Pending = { op };
		this.#pending.push(entry);
		this.gallery = op(this.gallery);
		this.saveState = 'saving';

		const result = this.#queue.then(() => this.#run(entry));
		this.#queue = result.catch(() => {});
		return result;
	}

	async #run(entry: Pending): Promise<boolean> {
		let ok = false;
		try {
			if (this.#expired) return false;
			await this.#persist(entry.op);
			ok = true;
			void this.#cache.set(this.#cacheKey, this.#confirmed).catch(() => {});
			return true;
		} catch (err) {
			await this.#fail(err);
			return false;
		} finally {
			this.#pending = this.#pending.filter((p) => p !== entry);
			this.#rebuildView();
			if (!ok) this.saveState = 'error';
			else if (this.#pending.length === 0) this.saveState = 'idle';
		}
	}

	#expire(): void {
		this.#expired = true;
		this.readOnly = true;
		this.notice = NOTICES.authExpired;
		this.#onAuthExpired?.();
	}

	async #fail(err: unknown): Promise<void> {
		const kind = err instanceof RepoError ? err.kind : 'unknown';
		if (kind === 'auth') {
			this.#pending = [];
			this.#expire();
			return;
		}
		if (kind === 'conflict') {
			try {
				this.#confirmed = await this.#fetchRemote();
			} catch {
				/* keep what we had */
			}
			this.notice = NOTICES.conflict;
			return;
		}
		this.notice = NOTICES.saveFailed;
	}

	#rebuildView(): void {
		this.gallery = this.#pending.reduce((g, p) => p.op(g), this.#confirmed);
	}

	/** Writes `op` against the confirmed state; on a conflict, once more against a fresh copy. */
	async #persist(op: GalleryOp): Promise<void> {
		for (let attempt = 0; ; attempt++) {
			const base = attempt === 0 ? this.#confirmed : await this.#fetchRemote();
			if (attempt > 0) this.#confirmed = base;
			const now = this.#now();
			const next = touch(now, base)(op(base));
			const writes = diffWrites(base, next, now);
			if (writes.length === 0) {
				this.#confirmed = next;
				return;
			}
			try {
				this.#confirmed = await this.#write(base, next, writes);
				return;
			} catch (err) {
				if (attempt === 0 && err instanceof RepoError && err.kind === 'conflict') continue;
				throw err;
			}
		}
	}

	async #write(base: Gallery, next: Gallery, writes: RepoWrite[]): Promise<Gallery> {
		const writer = this.#writer!;
		if (writeStrategy(writes) === 'put') {
			const w = writes[0] as Extract<RepoWrite, { value: unknown }>;
			const swap = w.action === 'create' ? null : (cidOf(base, w) ?? null);
			const { cid } = await writer.putRecord(w.collection, w.rkey, w.value, swap);
			return withWritten(next, w, cid);
		}
		// applyWrites has no per-record swap: check every touched record is as we last saw it.
		const current = await Promise.all(writes.map((w) => writer.getRecord(w.collection, w.rkey)));
		writes.forEach((w, i) => {
			const expected = w.action === 'create' ? undefined : cidOf(base, w);
			if ((current[i]?.cid ?? undefined) !== expected) {
				throw new RepoError('conflict', `${w.collection}/${w.rkey} changed since it was read`);
			}
		});
		await writer.applyWrites(writes);
		return this.#fetchRemote();
	}

	async #fetchRemote(): Promise<Gallery> {
		const did = this.#reader.did;
		const [galleryRecord, pageRecords] = await Promise.all([
			this.#reader.getRecord<unknown>(NSID_GALLERY, GALLERY_RKEY),
			this.#reader.listAll<unknown>(NSID_PAGE)
		]);
		const galleryValue = galleryRecord ? validateGallery(galleryRecord.value, did) : null;
		const gallery: RecordOf<GalleryRecord> | null =
			galleryRecord && galleryValue ? { ...galleryRecord, value: galleryValue } : null;
		const pages: PageInput[] = [];
		for (const record of pageRecords) {
			const valid = validatePage(record.value);
			if (valid) pages.push({ ...record, value: valid.page, keep: valid.keep });
		}
		return buildGallery(did, gallery, pages, this.#newTid(), this.#now());
	}
}

function cidOf(g: Gallery, w: RepoWrite): string | undefined {
	if (w.collection === NSID_GALLERY) return g.galleryCid;
	const page = g.pages.find((p) => p.rkey === w.rkey && !p.draft);
	return page?.cid;
}

/** The model after a single putRecord: the written record's new CID, and no longer a draft. */
function withWritten(next: Gallery, w: Extract<RepoWrite, { value: unknown }>, cid: string): Gallery {
	if (w.collection === NSID_GALLERY) {
		const value = w.value as GalleryRecord;
		return {
			...next,
			persisted: true,
			galleryCid: cid,
			galleryCreatedAt: value.createdAt,
			recordOrder: [...value.pages]
		};
	}
	return {
		...next,
		persisted: true,
		pages: next.pages.map((p) => {
			if (p.rkey !== w.rkey) return p;
			const { draft: _draft, ...rest } = p;
			return { ...rest, cid, updatedAt: (w.value as PageRecord).updatedAt };
		})
	};
}
