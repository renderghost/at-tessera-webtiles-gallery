import { describe, expect, it, vi } from 'vitest';
import { TileLoadError } from '@dasl/tile-loader';
import { LivePool } from './pool';
import { StageController, type StageItem, type StageTile } from './stage-controller.svelte';
import type { FrameHost } from './frame-host';

class FakeTile extends EventTarget implements StageTile {
	manifest = { name: 'Fake' };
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

function setup(n = 5, opts: { load?: (uri: string) => Promise<StageTile> } = {}) {
	const tiles = new Map<string, FakeTile>();
	const host = fakeHost();
	let clock = 0;
	const frames: FrameRequestCallback[] = [];
	const load = vi.fn(
		opts.load ??
			(async (uri: string) => {
				const t = tiles.get(uri) ?? new FakeTile();
				tiles.set(uri, t);
				return t;
			})
	);
	const stage = new StageController({
		pool: new LivePool(3),
		host: () => host as unknown as FrameHost,
		reducedMotion: () => false,
		loadTile: load,
		forget: vi.fn(),
		now: () => clock,
		raf: (cb) => {
			frames.push(cb);
			return frames.length;
		},
		cancelRaf: () => {}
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
		expect(host.keys()).toEqual([items[1].uri, items[2].uri, items[3].uri]);
		expect(host.unmount).toHaveBeenCalledWith(items[0].uri);
		expect(tiles.get(items[0].uri)!.close).toHaveBeenCalledTimes(1);
		expect(tiles.get(items[1].uri)!.close).not.toHaveBeenCalled();
		expect(stage.states[items[0].uri]).toEqual({ kind: 'idle' });
		expect(stage.states[items[3].uri]).toEqual({ kind: 'loading' });
		tiles.get(items[3].uri)!.dispatchEvent(new Event('load'));
		expect(stage.states[items[3].uri]).toEqual({ kind: 'live' });
	});

	it('returning to a live tile does not render it again', async () => {
		const { stage, tiles, items, flush } = setup(5);
		for (const i of [0, 1, 2, 0]) {
			stage.goTo(i, { animate: false });
			await flush();
		}
		expect(tiles.get(items[0].uri)!.renders).toBe(1);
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
		expect(stage.states[items[0].uri]).toMatchObject({ kind: 'error', reason: 'missing', action: 'remove' });
	});

	it('a tile error offers retry, and retry renders the tile again', async () => {
		const { stage, tiles, items, host, flush } = setup(2);
		stage.goTo(0, { animate: false });
		await flush();
		const tile = tiles.get(items[0].uri)!;
		tile.dispatchEvent(Object.assign(new Event('error'), { reason: 'timeout' }));
		expect(stage.states[items[0].uri]).toMatchObject({ kind: 'error', reason: 'timeout', action: 'retry' });
		stage.retry(items[0].key);
		await flush();
		await flush();
		expect(tile.close).toHaveBeenCalledTimes(1);
		expect(tile.renders).toBe(2);
		expect(host.mount).toHaveBeenCalledTimes(2);
		expect(stage.states[items[0].uri]).toEqual({ kind: 'loading' });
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
