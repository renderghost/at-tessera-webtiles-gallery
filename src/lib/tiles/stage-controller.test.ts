import { describe, expect, it, vi } from 'vitest';
import { TileLoadError } from '@dasl/tile-loader';
import { LivePool } from './pool';
import { StageController, type StageItem, type StageOptions, type StageTile } from './stage-controller.svelte';
import type { FrameHost } from './frame-host';

class FakeTile extends EventTarget implements StageTile {
	manifest: { name?: string; background_color?: string } = { name: 'Fake' };
	renders = 0;
	close = vi.fn(async () => true);
	renderContent(): HTMLIFrameElement {
		this.renders++;
		return document.createElement('iframe');
	}
}

function fakeHost() {
	const mounted = new Map<string, HTMLIFrameElement>();
	return {
		mounted,
		mount: vi.fn((key: string, frame: HTMLIFrameElement) => void mounted.set(key, frame)),
		place: vi.fn(),
		has: (key: string) => mounted.has(key),
		unmount: vi.fn((key: string) => void mounted.delete(key)),
		keys: () => [...mounted.keys()]
	};
}

const item = (key: string): StageItem => ({ key, uri: `at://did:plc:x/ing.dasl.masl/${key}`, name: key.toUpperCase(), preview: null });

function setup(
	n = 5,
	opts: { load?: (uri: string, key: string) => Promise<StageTile>; seen?: StageOptions['seen']; forgetUri?: StageOptions['forgetUri'] } = {}
) {
	const tiles = new Map<string, FakeTile>();
	const host = fakeHost();
	let clock = 0;
	const frames: FrameRequestCallback[] = [];
	const load = vi.fn(
		opts.load ??
			(async (_uri: string, key: string) => {
				const t = tiles.get(key) ?? new FakeTile();
				tiles.set(key, t);
				return t;
			})
	);
	const stage = new StageController({
		pool: new LivePool(3),
		host: () => host as unknown as FrameHost,
		reducedMotion: () => false,
		loadTile: load,
		forget: vi.fn(),
		forgetUri: opts.forgetUri ?? vi.fn(),
		now: () => clock,
		raf: (cb) => {
			frames.push(cb);
			return frames.length;
		},
		cancelRaf: () => {},
		seen: opts.seen
	});
	const items = Array.from({ length: n }, (_, i) => item(`t${i}`));
	stage.setItems(items);
	const tick = (ms = 16) => {
		clock += ms;
		const due = frames.splice(0);
		for (const cb of due) cb(clock);
	};
	const runOut = () => {
		for (let i = 0; i < 200 && frames.length; i++) tick();
	};
	const flush = () => new Promise((r) => setTimeout(r, 0));
	return { stage, host, tiles, load, items, tick, runOut, flush, get clock() { return clock; } };
}

describe('StageController', () => {
	it('goTo clamps', () => {
		const { stage } = setup(3);
		stage.trailing = 1;
		stage.goTo(10, { animate: false });
		expect(stage.index).toBe(3);
		stage.goTo(-4, { animate: false });
		expect(stage.index).toBe(0);
		expect(stage.position).toBe(0);
	});

	it('drag then dragEnd picks target via pickTarget', () => {
		const { stage, runOut } = setup(5);
		stage.pitch = 600;
		stage.dragStart(500, 300, 0);
		for (let i = 1; i <= 10; i++) stage.dragMove(500 - (0.55 * 600 * i) / 10, 302, i * 120);
		expect(stage.position).toBeCloseTo(0.55, 2);
		stage.dragEnd(1200);
		expect(stage.index).toBe(1);
		runOut();
		expect(stage.position).toBe(1);
	});

	it('a drag follows the finger across steps of different lengths', () => {
		const { stage } = setup(3);
		stage.goTo(1, { animate: false });
		// From a 400 px card back to another 400 px card is 424 px; on to a full-width card, 802 px.
		stage.steps = [424, 802];
		stage.dragStart(500, 300, 0);
		for (let i = 1; i <= 10; i++) stage.dragMove(500 + 30 * i, 302, i * 120);
		expect(stage.position).toBeCloseTo(1 - 300 / 424, 2);
		stage.dragEnd(1200);
		expect(stage.index).toBe(0);
	});

	it('a vertical drag asks for another page instead of moving', () => {
		const { stage } = setup(5);
		const onVertical = vi.fn();
		stage.onVerticalSwipe = onVertical;
		stage.dragStart(100, 400, 0);
		stage.dragMove(102, 300, 100);
		expect(stage.dragEnd(120)).toBe('y');
		expect(onVertical).toHaveBeenCalledWith(1);
		expect(stage.index).toBe(0);
	});

	it('settle mounts centre and evicts LRU beyond 3 with close()', async () => {
		const { stage, host, tiles, items, flush } = setup(5);
		for (const i of [0, 1, 2, 3]) {
			stage.goTo(i, { animate: false });
			await flush();
		}
		expect(host.keys()).toEqual([items[1].key, items[2].key, items[3].key]);
		expect(host.unmount).toHaveBeenCalledWith(items[0].key);
		expect(tiles.get(items[0].key)!.close).toHaveBeenCalledTimes(1);
		expect(tiles.get(items[1].key)!.close).not.toHaveBeenCalled();
		expect(stage.states[items[0].key]).toEqual({ kind: 'idle' });
		expect(stage.states[items[3].key]).toEqual({ kind: 'loading' });
		tiles.get(items[3].key)!.dispatchEvent(new Event('load'));
		expect(stage.states[items[3].key]).toEqual({ kind: 'live' });
	});

	it('returning to a live tile does not render it again', async () => {
		const { stage, tiles, items, flush } = setup(5);
		for (const i of [0, 1, 2, 0]) {
			stage.goTo(i, { animate: false });
			await flush();
		}
		expect(tiles.get(items[0].key)!.renders).toBe(1);
	});

	it('runs the same tile on two pages in two frames, one per entry', async () => {
		const { stage, host, load, flush } = setup(0);
		const shared = 'at://did:plc:x/ing.dasl.masl/same';
		stage.setItems([{ key: 'home-1', uri: shared, name: 'Same', preview: null }], null);
		await flush();
		stage.setItems([{ key: 'games-1', uri: shared, name: 'Same', preview: null }], null);
		await flush();
		expect(host.keys()).toEqual(['home-1', 'games-1']);
		expect(load).toHaveBeenCalledWith(shared, 'home-1');
		expect(load).toHaveBeenCalledWith(shared, 'games-1');
		expect(stage.states['home-1']).toEqual({ kind: 'loading' });
		expect(stage.states['games-1']).toEqual({ kind: 'loading' });
	});

	it('retain closes live tiles whose entries are gone, wherever they were', async () => {
		const { stage, host, tiles, items, flush } = setup(3);
		for (const i of [0, 1, 2]) {
			stage.goTo(i, { animate: false });
			await flush();
		}
		stage.retain(new Set([items[0].key, items[2].key]));
		expect(host.keys()).toEqual([items[0].key, items[2].key]);
		expect(tiles.get(items[1].key)!.close).toHaveBeenCalledTimes(1);
		expect(tiles.get(items[0].key)!.close).not.toHaveBeenCalled();
		expect(stage.states[items[1].key]).toEqual({ kind: 'idle' });
	});

	it('setItems keeps current key when reordered', () => {
		const { stage, items } = setup(3);
		stage.goTo(1, { animate: false });
		stage.setItems([items[2], items[0], items[1]]);
		expect(stage.index).toBe(2);
		expect(stage.position).toBe(2);
		stage.setItems([items[0], items[2]]);
		expect(stage.index).toBe(1);
	});

	it('rapid next() calls during animation end on the right index', () => {
		const { stage, tick, runOut } = setup(6);
		stage.next();
		tick();
		stage.next();
		tick();
		tick();
		stage.next();
		expect(stage.index).toBe(3);
		expect(stage.position).toBeGreaterThan(0);
		expect(stage.position).toBeLessThan(3);
		runOut();
		expect(stage.position).toBe(3);
		stage.prev();
		runOut();
		expect(stage.index).toBe(2);
		expect(stage.position).toBe(2);
	});

	it('load error sets error state with action', async () => {
		const { stage, items, flush } = setup(2, {
			load: async () => {
				throw new TileLoadError('not-found', 'gone');
			}
		});
		stage.goTo(0, { animate: false });
		await flush();
		expect(stage.states[items[0].key]).toMatchObject({ kind: 'error', reason: 'missing', action: 'remove' });
	});

	it('reload runs the author’s new version: the live copy restarts from a fresh record, and copies elsewhere are forgotten', async () => {
		const forgetUri = vi.fn();
		const versions: FakeTile[] = [];
		const { stage, host, items, flush } = setup(3, {
			forgetUri,
			load: async () => {
				const t = new FakeTile();
				t.manifest = { name: `v${versions.length + 1}` };
				versions.push(t);
				return t;
			}
		});
		stage.goTo(0, { animate: false });
		await flush();
		expect(versions).toHaveLength(1);
		const first = host.mounted.get('t0');

		stage.reload(items[0].uri);
		await flush();
		expect(forgetUri).toHaveBeenCalledWith(items[0].uri);
		expect(versions[0].close).toHaveBeenCalled();
		expect(versions).toHaveLength(2);
		expect(host.mounted.get('t0')).not.toBe(first);
		expect(stage.titles[items[0].uri]).toBe('v2');
	});

	it('remembers a running tile’s background colour from its manifest, for the bands around it', async () => {
		const { stage, items, flush } = setup(2, {
			load: async () => {
				const t = new FakeTile();
				t.manifest = { name: 'Six Count', background_color: '#1d1a16' };
				return t;
			}
		});
		stage.goTo(0, { animate: false });
		await flush();
		expect(stage.backgrounds[items[0].uri]).toBe('#1d1a16');
		stage.reload(items[0].uri);
		expect(stage.backgrounds[items[0].uri]).toBeUndefined();
	});

	it('a tile error offers retry, and retry renders the tile again', async () => {
		const { stage, tiles, items, host, flush } = setup(2);
		stage.goTo(0, { animate: false });
		await flush();
		const tile = tiles.get(items[0].key)!;
		tile.dispatchEvent(Object.assign(new Event('error'), { reason: 'timeout' }));
		expect(stage.states[items[0].key]).toMatchObject({ kind: 'error', reason: 'timeout', action: 'retry' });
		stage.retry(items[0].key);
		await flush();
		await flush();
		expect(tile.close).toHaveBeenCalledTimes(1);
		expect(tile.renders).toBe(2);
		expect(host.mount).toHaveBeenCalledTimes(2);
		expect(stage.states[items[0].key]).toEqual({ kind: 'loading' });
	});

	it('wheel steps once per gesture', () => {
		const { stage } = setup(4);
		for (let i = 0; i < 20; i++) stage.wheel(12, 1, i * 16);
		expect(stage.index).toBe(1);
	});
});

describe('StageController.setItems', () => {
	it('starts a new strip at its first slot when told to', () => {
		const { stage, items } = setup(4);
		stage.goTo(2, { animate: false });
		stage.setItems([item('p0'), item('p1'), item('p2')], null);
		expect(stage.index).toBe(0);
		stage.setItems(items, 't3');
		expect(stage.index).toBe(3);
	});

	it('does not interrupt an animation when the current tile stays put', () => {
		const { stage, items, tick } = setup(4);
		stage.next();
		tick();
		const mid = stage.position;
		stage.setItems([...items]);
		expect(stage.index).toBe(1);
		expect(stage.position).toBe(mid);
		tick();
		expect(stage.position).toBeGreaterThan(mid);
	});
});

describe('StageController.nameOf', () => {
	it('prefers the item name, then the running manifest name', async () => {
		const { stage, items, flush } = setup(2);
		expect(stage.nameOf({ ...items[0], name: 'Mine' })).toBe('Mine');
		expect(stage.nameOf({ ...items[1], name: '' })).toBe('Untitled tile');
		stage.goTo(0, { animate: false });
		await flush();
		expect(stage.nameOf({ ...items[0], name: '' })).toBe('Fake');
	});
});

describe('StageController.updated', () => {
	function seenFake(changed: Set<string>) {
		const observed: [string, string][] = [];
		const acknowledged: string[] = [];
		return {
			observed,
			acknowledged,
			observe: vi.fn(async (uri: string, cid: string) => (observed.push([uri, cid]), changed.has(uri))),
			acknowledge: vi.fn(async (uri: string) => void acknowledged.push(uri))
		};
	}
	const withCid = (cid: string | undefined) => async () => Object.assign(new FakeTile(), { manifestCid: cid });

	it('the check reads each tile’s size, name and colour, so its card is shaped before it starts (issue #7)', async () => {
		const seen = seenFake(new Set());
		const sized = async (uri: string) =>
			Object.assign(new FakeTile(), {
				manifestCid: 'bafy',
				manifest: uri === item('t3').uri ? { name: 'Three', sizing: { width: 400, height: 1480 }, background_color: '#123456' } : { name: 'Other' }
			});
		const { stage, items, flush } = setup(5, { seen, load: sized });
		expect(stage.knowsSizing(items[3])).toBe(false);
		await flush();
		await flush();
		expect(stage.sizings[items[3].uri]).toEqual({ width: 400, height: 1480 });
		expect(stage.backgrounds[items[3].uri]).toBe('#123456');
		expect(stage.nameOf({ ...items[3], name: '' })).toBe('Three');
		// Read, with no size declared: known to have none.
		expect(stage.knowsSizing(items[1])).toBe(true);
		expect(stage.sizings[items[1].uri]).toBeUndefined();
	});

	it('a tile the directory lists has its sizing known from the start', () => {
		const { stage, items } = setup(2);
		expect(stage.knowsSizing({ ...items[1], preview: { sizing: null } as never })).toBe(true);
		expect(stage.knowsSizing(items[1])).toBe(false);
	});

	it('every tile on the page is checked for changes, not only the one in view (§5.6)', async () => {
		const seen = seenFake(new Set([item('t3').uri]));
		const { stage, items, flush } = setup(5, { seen, load: withCid('bafyNew') });
		await flush();
		await flush();
		expect(new Set(seen.observed.map(([uri]) => uri))).toEqual(new Set(items.map((it) => it.uri)));
		expect(stage.index).toBe(0);
		expect(stage.isUpdated(items[3])).toBe(true);
		expect(stage.isUpdated(items[1])).toBe(false);
	});

	it('checks each page’s tiles once, a few at a time, and not while offline', async () => {
		const seen = seenFake(new Set());
		let inFlight = 0;
		let most = 0;
		const load = async () => {
			most = Math.max(most, ++inFlight);
			await new Promise((r) => setTimeout(r, 0));
			inFlight--;
			return Object.assign(new FakeTile(), { manifestCid: 'bafyA' });
		};
		const { stage, items, flush } = setup(8, { seen, load });
		for (let i = 0; i < 6; i++) await flush();
		// The one in view, and three more.
		expect(most).toBeLessThanOrEqual(4);
		expect(seen.observed).toHaveLength(8);

		stage.setItems([...items]);
		for (let i = 0; i < 3; i++) await flush();
		expect(seen.observed).toHaveLength(8);

		stage.setOffline(true);
		stage.setItems([...items, item('t9')]);
		for (let i = 0; i < 3; i++) await flush();
		expect(seen.observed.map(([uri]) => uri)).not.toContain(item('t9').uri);
	});

	it('a loaded tile whose manifest changed is marked updated, by URI, until acknowledged', async () => {
		const seen = seenFake(new Set([item('t0').uri]));
		const { stage, items, flush } = setup(2, { seen, load: withCid('bafyNew') });
		stage.goTo(0, { animate: false });
		await flush();
		await flush();
		expect(seen.observed).toContainEqual([items[0].uri, 'bafyNew']);
		expect(stage.isUpdated(items[0])).toBe(true);
		expect(stage.isUpdated(items[1])).toBe(false);

		stage.acknowledge(items[0].uri);
		expect(stage.isUpdated(items[0])).toBe(false);
		expect(seen.acknowledged).toEqual([items[0].uri]);
		// Nothing to acknowledge twice.
		stage.acknowledge(items[0].uri);
		expect(seen.acknowledged).toEqual([items[0].uri]);
	});

	it('a tile with no manifest CID is not looked up', async () => {
		const seen = seenFake(new Set());
		const { stage, flush } = setup(1, { seen, load: withCid(undefined) });
		stage.goTo(0, { animate: false });
		await flush();
		expect(seen.observe).not.toHaveBeenCalled();
	});
});

describe('StageController offline', () => {
	it('offline, the centre tile waits for a connection; back online, it starts', async () => {
		const { stage, items, load, flush } = setup(2);
		stage.setOffline(true);
		stage.goTo(1, { animate: false });
		await flush();
		expect(load).not.toHaveBeenCalledWith(items[1].uri, items[1].key);
		expect(stage.stateOf(items[1].key)).toMatchObject({ kind: 'error', reason: 'offline', message: 'Connect to the internet to run tiles.' });

		stage.setOffline(false);
		await flush();
		expect(load).toHaveBeenCalledWith(items[1].uri, items[1].key);
		expect(stage.stateOf(items[1].key).kind).not.toMatchObject({ reason: 'offline' });
	});

	it('a tile that failed for want of a connection tries again when it comes back', async () => {
		let fail = true;
		const { stage, items, load, flush } = setup(1, {
			load: async () => {
				if (fail) throw new TileLoadError('network', 'offline');
				return new FakeTile();
			}
		});
		stage.goTo(0, { animate: false });
		await flush();
		expect(stage.stateOf(items[0].key)).toMatchObject({ kind: 'error', reason: 'unreachable' });
		stage.setOffline(true);
		expect(stage.stateOf(items[0].key)).toMatchObject({ reason: 'offline' });

		fail = false;
		stage.setOffline(false);
		await flush();
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('a running tile keeps running when the connection goes', async () => {
		const { stage, items, tiles, flush } = setup(1);
		stage.goTo(0, { animate: false });
		await flush();
		tiles.get(items[0].key)!.dispatchEvent(new Event('load'));
		stage.setOffline(true);
		expect(stage.stateOf(items[0].key).kind).toBe('live');
	});
});
