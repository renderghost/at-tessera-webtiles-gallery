/**
 * The carousel's state machine: where the strip is, where it is heading, which
 * tiles are live, and what each slot shows. The view (Stage.svelte) draws it.
 */
import type { MaslSizing } from '@dasl/tile-lexicon';
import type { DirectoryTile } from '../directory/types';
import type { FrameHost } from './frame-host';
import type { Size } from './geometry';
import { DragTracker, WheelStepper, pickTarget, rubberBand } from './gestures';
import { LivePool } from './pool';
import {
	UNSUPPORTED_STATE,
	forgetTile,
	loadTileRecord,
	stateForLoadError,
	stateForTileError,
	type SlotState
} from './runtime';

export interface StageItem {
	/** The gallery entry's id: stable across reorders. */
	key: string;
	uri: string;
	name: string;
	emoji?: string;
	preview: DirectoryTile | null;
	sizing?: MaslSizing;
}

/** What the stage needs of a loaded tile (a `Tile` from @dasl/tile-loader). */
export interface StageTile extends EventTarget {
	readonly manifest?: { name?: string; sizing?: MaslSizing };
	renderContent(height?: number): HTMLIFrameElement;
	close(): Promise<boolean>;
}

export interface StageOptions {
	pool?: LivePool;
	host: () => FrameHost | null;
	reducedMotion: () => boolean;
	loadTile?: (uri: string) => Promise<StageTile>;
	forget?: (uri: string) => void;
	/** Wires size negotiation and links to a freshly mounted frame; returns its clean-up. */
	attach?: (tile: StageTile, frame: HTMLIFrameElement, item: StageItem) => (() => void) | void;
	now?: () => number;
	raf?: (cb: FrameRequestCallback) => number;
	cancelRaf?: (id: number) => void;
	durationMs?: number;
	/** The browser can't run tiles: every slot says so instead of loading. */
	unsupported?: boolean;
}

interface Live {
	tile: StageTile | null;
	ac: AbortController;
	cleanup?: () => void;
}

const IDLE: SlotState = { kind: 'idle' };
const LOADING: SlotState = { kind: 'loading' };
const LIVE: SlotState = { kind: 'live' };
const VERTICAL_SWIPE_PX = 40;
const STALE_RELEASE_MS = 100;

/** cubic-bezier(0.22, 1, 0.36, 1), the settle curve (spec §6.2). */
function settleEase(t: number): number {
	const [x1, y1, x2, y2] = [0.22, 1, 0.36, 1];
	const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
	let lo = 0;
	let hi = 1;
	let s = t;
	for (let i = 0; i < 24; i++) {
		s = (lo + hi) / 2;
		if (bez(x1, x2, s) < t) lo = s;
		else hi = s;
	}
	return bez(y1, y2, s);
}

export class StageController {
	items = $state.raw<StageItem[]>([]);
	index = $state(0);
	position = $state(0);
	states = $state<Record<string, SlotState>>({});
	/** Names from running tiles' manifests, for items the directory doesn't know. */
	titles = $state<Record<string, string>>({});
	/** Sizing from running tiles' manifests. */
	sizings = $state<Record<string, MaslSizing>>({});
	/** Bumped whenever a frame is mounted or unmounted, so the view re-places frames. */
	mounts = $state(0);
	/** Each live frame's negotiated size. */
	frameSizes = $state<Record<string, Size>>({});
	/** Slots after the items: the `+` card. */
	trailing = $state(0);
	/** Pixels between adjacent slot centres; the view keeps it current. */
	pitch = 600;
	onVerticalSwipe: ((step: 1 | -1) => void) | undefined;

	#pool: LivePool;
	#host: () => FrameHost | null;
	#reducedMotion: () => boolean;
	#load: (uri: string) => Promise<StageTile>;
	#forget: (uri: string) => void;
	#attach: StageOptions['attach'];
	#now: () => number;
	#raf: (cb: FrameRequestCallback) => number;
	#cancelRaf: (id: number) => void;
	#duration: number;
	#unsupported: boolean;

	#live = new Map<string, Live>();
	#tracker = new DragTracker();
	#stepper = new WheelStepper();
	#dragging = false;
	#dragFrom = 0;
	#lastMoveT = 0;
	#anim: { from: number; to: number; start: number; id: number } | null = null;

	constructor(opts: StageOptions) {
		this.#pool = opts.pool ?? new LivePool(3);
		this.#host = opts.host;
		this.#reducedMotion = opts.reducedMotion;
		this.#load = opts.loadTile ?? loadTileRecord;
		this.#forget = opts.forget ?? forgetTile;
		this.#attach = opts.attach;
		this.#now = opts.now ?? (() => performance.now());
		this.#raf = opts.raf ?? ((cb) => requestAnimationFrame(cb));
		this.#cancelRaf = opts.cancelRaf ?? ((id) => cancelAnimationFrame(id));
		this.#duration = opts.durationMs ?? 350;
		this.#unsupported = opts.unsupported ?? false;
	}

	get count(): number {
		return this.items.length + this.trailing;
	}

	get current(): StageItem | undefined {
		return this.items[this.index];
	}

	get dragging(): boolean {
		return this.#dragging;
	}

	stateOf(uri: string): SlotState {
		return this.states[uri] ?? IDLE;
	}

	/**
	 * Replaces the strip's items. The current tile stays current wherever it moved to;
	 * `keepKey` names another to land on, and `null` starts a new strip at its first slot.
	 */
	setItems(items: StageItem[], keepKey?: string | null): void {
		const key = keepKey === undefined ? this.items[this.index]?.key : keepKey;
		this.items = items;
		let i = key == null ? -1 : items.findIndex((it) => it.key === key);
		if (i < 0) i = keepKey === null ? 0 : this.#clamp(this.index);
		if (i === this.index && this.index < this.count) {
			if (!this.#anim) this.settle();
			return;
		}
		this.#stop();
		this.index = i;
		this.position = i;
		this.settle();
	}

	goTo(index: number, opts: { animate?: boolean } = {}): void {
		this.index = this.#clamp(index);
		if (opts.animate === false || this.#reducedMotion()) {
			this.#stop();
			this.position = this.index;
			this.settle();
			return;
		}
		this.#animate();
	}

	next(): void {
		this.goTo(this.index + 1);
	}

	prev(): void {
		this.goTo(this.index - 1);
	}

	dragStart(x: number, y: number, t: number): void {
		this.#stop();
		this.#tracker.start(x, y, t);
		this.#dragging = true;
		this.#dragFrom = this.position;
		this.#lastMoveT = t;
	}

	dragMove(x: number, y: number, t: number): void {
		if (!this.#dragging) return;
		this.#tracker.move(x, y, t);
		this.#lastMoveT = t;
		if (this.#tracker.axis() === 'x') {
			this.position = rubberBand(this.#dragFrom - this.#tracker.dx / (this.pitch || 1), this.count);
		}
	}

	/** Ends a drag: 'x' settled somewhere, 'y' asked for another page, 'tap' moved too little to be either. */
	dragEnd(t: number): 'x' | 'y' | 'tap' {
		if (!this.#dragging) return 'tap';
		this.#dragging = false;
		const axis = this.#tracker.axis();
		if (axis === 'x') {
			const velocityX = t - this.#lastMoveT > STALE_RELEASE_MS ? 0 : this.#tracker.velocityX();
			this.goTo(
				pickTarget({
					start: Math.round(this.#dragFrom),
					position: this.position,
					velocityX,
					pitch: this.pitch || 1,
					n: this.count
				})
			);
			return 'x';
		}
		if (this.position !== this.index) this.goTo(this.index);
		if (axis === 'y') {
			const dy = this.#tracker.dy;
			if (Math.abs(dy) >= VERTICAL_SWIPE_PX) this.onVerticalSwipe?.(dy < 0 ? 1 : -1);
			return 'y';
		}
		return 'tap';
	}

	/** Abandons a drag (pointercancel): back to where it was going. */
	dragCancel(): void {
		if (!this.#dragging) return;
		this.#dragging = false;
		this.goTo(this.index);
	}

	wheel(dx: number, dy: number, t: number): void {
		const step = this.#stepper.push(dx, dy, t);
		if (step) this.goTo(this.index + step);
	}

	/** The strip has arrived: the centre tile becomes (or stays) live, and the least recent beyond 3 is closed. */
	settle(): void {
		const item = this.current;
		if (!item || !this.#host()) return;
		this.#start(item);
	}

	retry(key: string): void {
		const item = this.items.find((it) => it.key === key);
		if (!item) return;
		const { uri } = item;
		const entry = this.#live.get(uri);
		this.#teardown(uri);
		this.#forget(uri);
		this.states[uri] = IDLE;
		const closed = entry?.tile ? entry.tile.close().catch(() => false) : Promise.resolve(true);
		void closed.then(() => {
			if (this.current?.uri === uri && !this.#live.has(uri)) this.settle();
		});
	}

	/** Closes every live tile (the stage is going away). */
	destroy(): void {
		this.#stop();
		for (const uri of [...this.#live.keys()]) this.#evict(uri);
	}

	setFrameSize(uri: string, size: Size): void {
		const prev = this.frameSizes[uri];
		if (prev && prev.width === size.width && prev.height === size.height) return;
		this.frameSizes[uri] = { width: size.width, height: size.height };
	}

	#clamp(i: number): number {
		const max = Math.max(0, this.count - 1);
		return Math.min(Math.max(Math.round(Number.isFinite(i) ? i : 0), 0), max);
	}

	#stop(): void {
		if (this.#anim) this.#cancelRaf(this.#anim.id);
		this.#anim = null;
	}

	#animate(): void {
		this.#stop();
		const anim = { from: this.position, to: this.index, start: this.#now(), id: 0 };
		if (anim.from === anim.to) {
			this.settle();
			return;
		}
		const step = () => {
			if (this.#anim !== anim) return;
			const t = Math.min(1, (this.#now() - anim.start) / this.#duration);
			this.position = t >= 1 ? anim.to : anim.from + (anim.to - anim.from) * settleEase(t);
			if (t >= 1) {
				this.#anim = null;
				this.settle();
			} else {
				anim.id = this.#raf(step);
			}
		};
		this.#anim = anim;
		anim.id = this.#raf(step);
	}

	#start(item: StageItem): void {
		const { uri } = item;
		if (this.#unsupported) {
			this.states[uri] = UNSUPPORTED_STATE;
			return;
		}
		if (!this.#live.has(uri) && this.stateOf(uri).kind === 'error') return; // waits for retry
		for (const evicted of this.#pool.touch(uri)) if (evicted !== uri) this.#evict(evicted);
		if (this.#live.has(uri)) return;
		const entry: Live = { tile: null, ac: new AbortController() };
		this.#live.set(uri, entry);
		this.states[uri] = LOADING;
		this.#load(uri).then(
			(tile) => {
				if (this.#live.get(uri) !== entry) return;
				const host = this.#host();
				if (!host) return void this.#teardown(uri);
				entry.tile = tile;
				const name = tile.manifest?.name;
				if (name && !this.titles[uri]) this.titles[uri] = name;
				const sizing = tile.manifest?.sizing;
				if (sizing && !this.sizings[uri]) this.sizings[uri] = sizing;
				const signal = entry.ac.signal;
				tile.addEventListener('load', () => (this.states[uri] = LIVE), { signal });
				tile.addEventListener('error', (ev) => (this.states[uri] = stateForTileError(ev)), { signal });
				tile.addEventListener('stopped', (ev) => (this.states[uri] = stateForTileError(ev)), { signal });
				const frame = tile.renderContent();
				host.mount(uri, frame, item.name || name || 'Tile');
				this.mounts++;
				const cleanup = this.#attach?.(tile, frame, item);
				if (cleanup) entry.cleanup = cleanup;
			},
			(error: unknown) => {
				if (this.#live.get(uri) !== entry) return;
				this.#live.delete(uri);
				this.#pool.delete(uri);
				this.states[uri] = stateForLoadError(error);
			}
		);
	}

	/** Takes a live tile's frame down without closing it. */
	#teardown(uri: string): void {
		const entry = this.#live.get(uri);
		if (!entry) return;
		this.#live.delete(uri);
		entry.ac.abort();
		try {
			entry.cleanup?.();
		} catch {
			// a clean-up that throws still leaves the frame to be removed
		}
		this.#host()?.unmount(uri);
		this.mounts++;
		delete this.frameSizes[uri];
	}

	#evict(uri: string): void {
		const entry = this.#live.get(uri);
		this.#pool.delete(uri);
		this.#teardown(uri);
		void entry?.tile?.close().catch(() => false);
		this.states[uri] = IDLE;
	}
}
