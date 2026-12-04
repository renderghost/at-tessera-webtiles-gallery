import { describe, expect, it, vi } from 'vitest';
import { RepoError, type RecordOf, type RepoReader, type RepoWrite, type RepoWriter } from '../at/repo';
import { NSID_GALLERY, NSID_PAGE } from '../at/ids';
import { GalleryStore, type GalleryCache } from './store.svelte';
import { addPage, addTile, deletePage, moveTile, pageOf, renamePage } from './ops';
import type { TileEntry } from './model';

const DID = 'did:plc:owneraaaaaaaaaaaaaaaaaaa';
const T0 = '2026-12-01T00:00:00.000Z';
const tileUri = (r: string) => `at://did:plc:makercccccccccccccccccccc/ing.dasl.masl/${r}`;
const entry = (id: string): TileEntry => ({ id, uri: tileUri(id), addedAt: T0 });
const pageUri = (rkey: string) => `at://${DID}/${NSID_PAGE}/${rkey}`;

type Stored = { cid: string; value: unknown };

/** An in-memory repo that can be told to conflict, fail or expire. */
class FakeRepo implements RepoWriter {
	did = DID;
	records = new Map<string, Stored>();
	#n = 0;
	puts: { collection: string; rkey: string; swapRecord?: string | null }[] = [];
	applies: RepoWrite[][] = [];
	/** Runs before each write; may mutate records (another device) or throw. */
	beforeWrite: (() => void) | undefined;
	readError: RepoError | undefined;

	key = (c: string, r: string) => `${c}/${r}`;
	cid = () => `cid${++this.#n}`;

	seed(collection: string, rkey: string, value: unknown) {
		const cid = this.cid();
		this.records.set(this.key(collection, rkey), { cid, value });
		return cid;
	}

	async getRecord<T>(collection: string, rkey: string): Promise<RecordOf<T> | null> {
		if (this.readError) throw this.readError;
		const rec = this.records.get(this.key(collection, rkey));
		return rec ? { uri: `at://${DID}/${collection}/${rkey}`, cid: rec.cid, value: structuredClone(rec.value) as T } : null;
	}

	async listAll<T>(collection: string): Promise<RecordOf<T>[]> {
		if (this.readError) throw this.readError;
		return [...this.records.entries()]
			.filter(([k]) => k.startsWith(`${collection}/`))
			.map(([k, rec]) => ({ uri: `at://${DID}/${k}`, cid: rec.cid, value: structuredClone(rec.value) as T }));
	}

	async putRecord(collection: string, rkey: string, value: unknown, swapRecord?: string | null) {
		this.puts.push({ collection, rkey, swapRecord });
		this.beforeWrite?.();
		const current = this.records.get(this.key(collection, rkey));
		if (swapRecord !== undefined && (swapRecord ?? undefined) !== current?.cid) {
			throw new RepoError('conflict', 'InvalidSwap', 400);
		}
		const cid = this.seed(collection, rkey, structuredClone(value));
		return { uri: `at://${DID}/${collection}/${rkey}`, cid };
	}

	async applyWrites(writes: RepoWrite[]) {
		this.applies.push(writes);
		this.beforeWrite?.();
		for (const w of writes) {
			if (w.action === 'delete') this.records.delete(this.key(w.collection, w.rkey));
			else this.seed(w.collection, w.rkey, structuredClone(w.value));
		}
	}

	async uploadBlob(): Promise<unknown> {
		return {};
	}

	value<T>(collection: string, rkey: string): T | undefined {
		return this.records.get(this.key(collection, rkey))?.value as T | undefined;
	}
}

function memoryCache(): GalleryCache & { data: Map<string, unknown> } {
	const data = new Map<string, unknown>();
	return {
		data,
		get: async (k) => structuredClone(data.get(k)) as never,
		set: async (k, v) => void data.set(k, structuredClone(v))
	};
}

function seededRepo() {
	const repo = new FakeRepo();
	repo.seed(NSID_PAGE, 'p1', { $type: NSID_PAGE, name: 'Home', tiles: [entry('a')], createdAt: T0, updatedAt: T0 });
	repo.seed(NSID_PAGE, 'p2', { $type: NSID_PAGE, name: 'Games', tiles: [], createdAt: T0, updatedAt: T0 });
	repo.seed(NSID_GALLERY, 'self', { $type: NSID_GALLERY, pages: [pageUri('p1'), pageUri('p2')], createdAt: T0, updatedAt: T0 });
	return repo;
}

let tid = 0;
function makeStore(repo: FakeRepo, extra: Partial<ConstructorParameters<typeof GalleryStore>[0]> = {}) {
	return new GalleryStore({
		reader: repo,
		writer: repo,
		confirmFirstWrite: async () => true,
		now: () => '2026-12-04T12:00:00.000Z',
		newTid: () => `tid${++tid}`,
		cache: memoryCache(),
		isOnline: () => true,
		...extra
	});
}

describe('GalleryStore', () => {
	it('back online, a quiet reload makes the cached copy editable without unloading it', async () => {
		const repo = seededRepo();
		const cache = memoryCache();
		await makeStore(repo, { cache }).load();
		repo.readError = new RepoError('network', 'offline');
		let onLine = false;
		const store = makeStore(repo, { cache, isOnline: () => onLine });
		await store.load();
		expect(store.readOnly).toBe(true);
		expect(store.notice?.kind).toBe('offline');

		repo.readError = undefined;
		onLine = true;
		const reloading = store.load({ quiet: true });
		// Still showing the gallery while it asks.
		expect(store.loading).toBe(false);
		await reloading;
		expect(store.readOnly).toBe(false);
		expect(store.notice).toBeNull();
		expect(store.gallery.pages.map((p) => p.name)).toEqual(['Home', 'Games']);
	});

	it('a load that fails while online says the server could not be reached, and keeps trying until it answers', async () => {
		const repo = seededRepo();
		const cache = memoryCache();
		await makeStore(repo, { cache }).load();
		repo.readError = new RepoError('unknown', 'Bad gateway', 502);
		const timers: { fn: () => void; ms: number }[] = [];
		const store = makeStore(repo, { cache, schedule: (fn, ms) => void timers.push({ fn, ms }) });
		await store.load();
		expect(store.readOnly).toBe(true);
		expect(store.notice?.kind).toBe('unreachable');
		expect(store.notice?.message).toMatch(/Couldn’t reach your server/);
		expect(timers.map((t) => t.ms)).toEqual([2000]);

		// Still down: it waits longer before the next try.
		timers.shift()!.fn();
		await vi.waitFor(() => expect(timers.map((t) => t.ms)).toEqual([5000]));

		repo.readError = undefined;
		timers.shift()!.fn();
		await vi.waitFor(() => expect(store.readOnly).toBe(false));
		expect(store.notice).toBeNull();
		expect(timers).toEqual([]);
		expect(store.gallery.pages.map((p) => p.name)).toEqual(['Home', 'Games']);
	});

	it('a load that fails while offline waits for the connection instead of retrying', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('network', 'offline');
		const timers: number[] = [];
		const store = makeStore(repo, { isOnline: () => false, schedule: (_fn, ms) => void timers.push(ms) });
		await store.load();
		expect(timers).toEqual([]);
	});

	it('a load that fails with no saved copy keeps trying too', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('network', 'fetch failed');
		const timers: (() => void)[] = [];
		const store = makeStore(repo, { schedule: (fn) => void timers.push(fn) });
		await store.load();
		expect(store.loadError).toBeTruthy();
		repo.readError = undefined;
		timers.shift()!();
		await vi.waitFor(() => expect(store.loadError).toBeNull());
		expect(store.readOnly).toBe(false);
	});

	it('a disposed store stops retrying', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('network', 'fetch failed');
		const timers: (() => void)[] = [];
		const store = makeStore(repo, { schedule: (fn) => void timers.push(fn) });
		await store.load();
		const reads = vi.spyOn(repo, 'getRecord');
		store.dispose();
		timers.shift()!();
		await Promise.resolve();
		expect(reads).not.toHaveBeenCalled();
	});

	it('an ended session is not retried', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('auth', 'expired', 401);
		const timers: number[] = [];
		const store = makeStore(repo, { schedule: (_fn, ms) => void timers.push(ms) });
		await store.load();
		expect(timers).toEqual([]);
	});

	it('loads and validates the gallery', async () => {
		const repo = seededRepo();
		repo.seed(NSID_PAGE, 'bad', { name: 42 });
		const store = makeStore(repo);
		await store.load();
		expect(store.loading).toBe(false);
		expect(store.readOnly).toBe(false);
		expect(store.gallery.pages.map((p) => p.rkey)).toEqual(['p1', 'p2']);
	});

	it('first write asks for confirmation and persists', async () => {
		const repo = new FakeRepo();
		const confirmFirstWrite = vi.fn(async () => true);
		const store = makeStore(repo, { confirmFirstWrite });
		await store.load();
		expect(store.gallery.persisted).toBe(false);
		const home = store.gallery.pages[0].rkey;

		await expect(store.apply(addTile(home, entry('a')))).resolves.toBe(true);
		expect(confirmFirstWrite).toHaveBeenCalledOnce();
		expect(repo.value(NSID_PAGE, home)).toMatchObject({ name: 'Home', tiles: [entry('a')] });
		expect(repo.value(NSID_GALLERY, 'self')).toMatchObject({ pages: [pageUri(home)] });
		expect(store.gallery.persisted).toBe(true);
		expect(store.gallery.pages[0].draft).toBeFalsy();
		expect(store.gallery.pages[0].cid).toBeTruthy();

		await store.apply(addTile(home, entry('b')));
		expect(confirmFirstWrite).toHaveBeenCalledOnce();
	});

	it('declined confirmation changes nothing', async () => {
		const repo = new FakeRepo();
		const store = makeStore(repo, { confirmFirstWrite: async () => false });
		await store.load();
		const before = store.gallery;
		await expect(store.apply(addTile(before.pages[0].rkey, entry('a')))).resolves.toBe(false);
		expect(store.gallery).toEqual(before);
		expect(repo.records.size).toBe(0);
	});

	it('rename uses putRecord with swapRecord', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		const cid = pageOf(store.gallery, 'p2')!.cid;
		await expect(store.apply(renamePage('p2', 'Play'))).resolves.toBe(true);
		expect(repo.puts).toEqual([{ collection: NSID_PAGE, rkey: 'p2', swapRecord: cid }]);
		expect(repo.value<{ name: string }>(NSID_PAGE, 'p2')!.name).toBe('Play');
		expect(pageOf(store.gallery, 'p2')!.cid).not.toBe(cid);
		expect(store.saveState).toBe('idle');
	});

	it('a rewrite keeps tiles past the cap and fields it does not know', async () => {
		const repo = seededRepo();
		const tiles = Array.from({ length: 501 }, (_, i) => ({ id: `t${i}`, uri: tileUri(`r${i}`), addedAt: T0, pinned: i === 0 }));
		repo.seed(NSID_PAGE, 'p2', { $type: NSID_PAGE, name: 'Games', tiles, createdAt: T0, updatedAt: T0, note: 'kept' });
		const store = makeStore(repo);
		await store.load();
		expect(pageOf(store.gallery, 'p2')!.tiles).toHaveLength(500);
		await expect(store.apply(renamePage('p2', 'Play'))).resolves.toBe(true);
		const v = repo.value<{ tiles: { pinned?: boolean }[]; note: string }>(NSID_PAGE, 'p2')!;
		expect(v.tiles).toHaveLength(501);
		expect(v.tiles[0].pinned).toBe(true);
		expect(v.note).toBe('kept');
	});

	it('applies the change optimistically before the write lands', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		const pending = store.apply(renamePage('p2', 'Play'));
		expect(pageOf(store.gallery, 'p2')!.name).toBe('Play');
		expect(store.saveState).toBe('saving');
		await pending;
	});

	it('conflict reapplies once against remote', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		// Another device adds a tile to the same page first.
		repo.beforeWrite = () => {
			repo.beforeWrite = undefined;
			repo.seed(NSID_PAGE, 'p1', { $type: NSID_PAGE, name: 'Home', tiles: [entry('a'), entry('x')], createdAt: T0, updatedAt: T0 });
		};
		await expect(store.apply(addTile('p1', entry('b')))).resolves.toBe(true);
		expect(repo.value<{ tiles: TileEntry[] }>(NSID_PAGE, 'p1')!.tiles.map((t) => t.id)).toEqual(['a', 'x', 'b']);
		expect(pageOf(store.gallery, 'p1')!.tiles.map((t) => t.id)).toEqual(['a', 'x', 'b']);
		expect(store.notice).toBeNull();
	});

	it('second conflict rolls back with notice', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		let n = 0;
		repo.beforeWrite = () => {
			n++;
			repo.seed(NSID_PAGE, 'p1', { $type: NSID_PAGE, name: `Remote ${n}`, tiles: [entry('a')], createdAt: T0, updatedAt: T0 });
		};
		await expect(store.apply(addTile('p1', entry('b')))).resolves.toBe(false);
		expect(store.notice).toEqual({
			kind: 'conflict-reloaded',
			message: 'Changed on another device. We’ve reloaded your gallery.'
		});
		repo.beforeWrite = undefined;
		const remote = pageOf(store.gallery, 'p1')!;
		expect(remote.name).toBe(repo.value<{ name: string }>(NSID_PAGE, 'p1')!.name);
		expect(remote.tiles.map((t) => t.id)).toEqual(['a']);
	});

	it('multi-record writes check freshness first and treat a stale record as a conflict', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		// The gallery changed remotely (another device added a page) before our delete.
		repo.seed(NSID_PAGE, 'p3', { $type: NSID_PAGE, name: 'Other', tiles: [], createdAt: T0, updatedAt: T0 });
		repo.seed(NSID_GALLERY, 'self', { $type: NSID_GALLERY, pages: [pageUri('p1'), pageUri('p2'), pageUri('p3')], createdAt: T0, updatedAt: T0 });
		await expect(store.apply(deletePage('p2'))).resolves.toBe(true);
		expect(repo.applies).toHaveLength(1);
		expect(repo.value<{ pages: string[] }>(NSID_GALLERY, 'self')!.pages).toEqual([pageUri('p1'), pageUri('p3')]);
		expect(store.gallery.pages.map((p) => p.rkey)).toEqual(['p1', 'p3']);
	});

	it('auth error rolls back and marks expired', async () => {
		const repo = seededRepo();
		const onAuthExpired = vi.fn();
		const store = makeStore(repo, { onAuthExpired });
		await store.load();
		const before = store.gallery;
		repo.beforeWrite = () => {
			throw new RepoError('auth', 'ExpiredToken', 400);
		};
		await expect(store.apply(renamePage('p1', 'Nope'))).resolves.toBe(false);
		expect(store.gallery).toEqual(before);
		expect(store.notice).toEqual({
			kind: 'auth-expired',
			message: 'Your session has ended. Sign in again to keep editing.'
		});
		expect(onAuthExpired).toHaveBeenCalledOnce();
		expect(store.readOnly).toBe(true);
	});

	it('auth failure on load marks expired and keeps the cached copy read-only', async () => {
		const repo = seededRepo();
		const cache = memoryCache();
		await makeStore(repo, { cache }).load();
		repo.readError = new RepoError('auth', 'ExpiredToken', 401);
		const onAuthExpired = vi.fn();
		const store = makeStore(repo, { cache, onAuthExpired });
		await store.load();
		expect(onAuthExpired).toHaveBeenCalledOnce();
		expect(store.notice?.kind).toBe('auth-expired');
		expect(store.loadError).toBeNull();
		expect(store.readOnly).toBe(true);
		expect(store.gallery.pages.map((p) => p.rkey)).toEqual(['p1', 'p2']);
		await expect(store.apply(renamePage('p1', 'X'))).resolves.toBe(false);
	});

	it('auth failure on load without a cache says to sign in again', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('auth', 'ExpiredToken', 401);
		const store = makeStore(repo, { onAuthExpired: vi.fn() });
		await store.load();
		expect(store.loadError).toBe('Your session has ended. Sign in again to see your gallery.');
	});

	it('a failed save rolls back with a notice', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		const before = store.gallery;
		repo.beforeWrite = () => {
			throw new RepoError('network', 'down');
		};
		await expect(store.apply(moveTile('p1', 'a', 0))).resolves.toBe(true); // no-op: nothing to write
		await expect(store.apply(addPage({ rkey: 'p9', name: 'New', tiles: [], createdAt: T0, updatedAt: T0 }))).resolves.toBe(false);
		expect(store.gallery).toEqual(before);
		expect(store.notice?.kind).toBe('save-failed');
		expect(store.notice?.message).toBe('Couldn’t save. Check your connection and try again.');
		expect(store.saveState).toBe('error');
	});

	it('rapid edits are written in order and all land', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		const a = store.apply(addTile('p2', entry('m')));
		const b = store.apply(addTile('p2', entry('n')));
		const c = store.apply(renamePage('p2', 'Play'));
		expect(pageOf(store.gallery, 'p2')!.tiles.map((t) => t.id)).toEqual(['m', 'n']);
		await expect(Promise.all([a, b, c])).resolves.toEqual([true, true, true]);
		expect(repo.value<{ name: string; tiles: TileEntry[] }>(NSID_PAGE, 'p2')).toMatchObject({
			name: 'Play',
			tiles: [entry('m'), entry('n')]
		});
		expect(pageOf(store.gallery, 'p2')!.name).toBe('Play');
	});

	it('a failed edit keeps later queued edits', async () => {
		const repo = seededRepo();
		const store = makeStore(repo);
		await store.load();
		let calls = 0;
		repo.beforeWrite = () => {
			if (++calls === 1) throw new RepoError('unknown', 'boom', 500);
		};
		const a = store.apply(renamePage('p1', 'First'));
		const b = store.apply(renamePage('p2', 'Second'));
		await expect(Promise.all([a, b])).resolves.toEqual([false, true]);
		expect(pageOf(store.gallery, 'p1')!.name).toBe('Home');
		expect(pageOf(store.gallery, 'p2')!.name).toBe('Second');
	});

	it('network failure on load uses cached copy read-only', async () => {
		const repo = seededRepo();
		const cache = memoryCache();
		const first = makeStore(repo, { cache });
		await first.load();

		repo.readError = new RepoError('network', 'offline');
		const second = makeStore(repo, { cache, isOnline: () => false });
		await second.load();
		expect(second.gallery.pages.map((p) => p.rkey)).toEqual(['p1', 'p2']);
		expect(second.readOnly).toBe(true);
		expect(second.notice?.kind).toBe('offline');
		await expect(second.apply(renamePage('p1', 'X'))).resolves.toBe(false);
	});

	it('load failure without a cache reports an error', async () => {
		const repo = seededRepo();
		repo.readError = new RepoError('network', 'offline');
		const store = makeStore(repo);
		await store.load();
		expect(store.loadError).toBeTruthy();
		expect(store.readOnly).toBe(true);
	});

	it('public reader is read-only', async () => {
		const repo = seededRepo();
		const reader: RepoReader = { did: repo.did, getRecord: (c, r) => repo.getRecord(c, r), listAll: (c) => repo.listAll(c) };
		const store = new GalleryStore({ reader, confirmFirstWrite: async () => true, cache: memoryCache(), isOnline: () => true });
		await store.load();
		expect(store.readOnly).toBe(true);
		const before = store.gallery;
		await expect(store.apply(renamePage('p1', 'X'))).resolves.toBe(false);
		expect(store.gallery).toBe(before);
	});

	it('offline edits are refused with a notice', async () => {
		const repo = seededRepo();
		const store = makeStore(repo, { isOnline: () => false });
		await store.load();
		await expect(store.apply(renamePage('p1', 'X'))).resolves.toBe(false);
		expect(store.notice?.kind).toBe('offline');
		expect(repo.puts).toHaveLength(0);
	});
});
