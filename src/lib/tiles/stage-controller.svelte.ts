/**
 * The carousel's state machine: where the strip is, where it is heading, which
 * tiles are live, and what each slot shows. The view (Stage.svelte) draws it.
 */
import type { MaslSizing } from '@dasl/tile-lexicon';
import type { CardWidth, TileView } from '../gallery/schema';
import type { DirectoryTile } from '../directory/types';
import type { FrameHost } from './frame-host';
import type { Size } from './geometry';
import { DragTracker, StripTrack, WheelStepper, pickTarget, rubberBand } from './gestures';
import { LivePool } from './pool';
import {
	OFFLINE_STATE,
	UNSUPPORTED_STATE,
	forgetTile,
	forgetTileUri,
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
	/** Its height on its card (issues #5, #7): absent means Fill. */
	view?: TileView;
	/** Its card's width (issue #7): absent means the default for its kind. */
	cardWidth?: CardWidth;
}

/** What the stage needs of a loaded tile (a `Tile` from @dasl/tile-loader). */
/** Records read at once when checking a page's tiles for new versions. */
const SURVEY_AT_ONCE = 3;

export interface StageTile extends EventTarget {
	readonly manifest?: { name?: string; sizing?: MaslSizing; background_color?: string };
	/** The CID of its manifest alone: changes when its author publishes a new version. */
	readonly manifestCid?: string;
	renderContent(height?: number): HTMLIFrameElement;
	close(): Promise<boolean>;
}

export interface StageOptions {
	pool?: LivePool;
	host: () => FrameHost | null;
	reducedMotion: () => boolean;
	/** Loads the tile for one gallery entry: each entry runs its own copy (spec §5.3). */
	loadTile?: (uri: string, key: string) => Promise<StageTile>;
	forget?: (key: string) => void;
	/** Forgets every cached copy of a tile, on any page. */
	forgetUri?: (uri: string) => void;
	/** Wires size negotiation and links to a freshly mounted frame; returns its clean-up. */
	attach?: (tile: StageTile, frame: HTMLIFrameElement, item: StageItem) => (() => void) | void;
	now?: () => number;
	raf?: (cb: FrameRequestCallback) => number;
	cancelRaf?: (id: number) => void;
	durationMs?: number;
	/** The browser can't run tiles: every slot says so instead of loading. */
	unsupported?: boolean;
	/** Which version of each tile this device has seen (a SeenStore), for the "updated" dots. */
	seen?: {
		observe(uri: string, manifestCid: string): Promise<boolean>;
		acknowledge(uri: string): Promise<void>;
	};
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
	/** Slot states, by entry key. */
	states = $state<Record<string, SlotState>>({});
	/** Names from running tiles' manifests, for items the directory doesn't know. */
	titles = $state<Record<string, string>>({});
	/** Sizing from tiles' manifests, read as they start or as the page is checked for changes. */
	sizings = $state<Record<string, MaslSizing>>({});
	/** Tiles whose manifest has been read: their sizing, or that they declare none, is known. */
	described = $state<Record<string, true>>({});
	/** Background colours from running tiles' manifests, unchecked: for the cards' fill and the stage's tint. */
	backgrounds = $state<Record<string, string>>({});
	/** Bumped whenever a frame is mounted or unmounted, so the view re-places frames. */
	mounts = $state(0);
	/** Each live frame's negotiated size, by entry key. */
	frameSizes = $state<Record<string, Size>>({});
	/** Tiles changed by their author since this device last looked, by URI (§5.6). */
	updated = $state<Record<string, true>>({});
	/** Slots after the items: the `+` card. */
	trailing = $state(0);
	/** Pixels from each slot's centre to the next's (they differ with card widths); the view keeps them current. */
	steps: number[] = [];
	/** The step to use with fewer than two slots. */
	pitch = 600;
	onVerticalSwipe: ((step: 1 | -1) => void) | undefined;

	#pool: LivePool;
	#host: () => FrameHost | null;
	#reducedMotion: () => boolean;
	#load: (uri: string, key: string) => Promise<StageTile>;
	#forget: (key: string) => void;
	#forgetUri: (uri: string) => void;
	#attach: StageOptions['attach'];
	#now: () => number;
	#raf: (cb: FrameRequestCallback) => number;
	#cancelRaf: (id: number) => void;
	#duration: number;
	#unsupported: boolean;
	#seen: StageOptions['seen'];
	#offline = false;
	/** Entries whose record has been checked for a new version this session (§5.6). */
	#surveyed = new Set<string>();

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
		this.#forgetUri = opts.forgetUri ?? forgetTileUri;
		this.#attach = opts.attach;
		this.#now = opts.now ?? (() => performance.now());
		this.#raf = opts.raf ?? ((cb) => requestAnimationFrame(cb));
		this.#cancelRaf = opts.cancelRaf ?? ((id) => cancelAnimationFrame(id));
		this.#duration = opts.durationMs ?? 350;
		this.#unsupported = opts.unsupported ?? false;
		this.#seen = opts.seen;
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

	/** What to call an item: its label or directory name, else its running manifest's name. */
	/** Whether its author has changed it since this device last looked. */
	isUpdated(item: StageItem): boolean {
		return this.updated[item.uri] === true;
	}

	/** The person has looked at it: the change is no longer news, here or on the next visit. */
	acknowledge(uri: string): void {
		if (!this.updated[uri]) return;
		delete this.updated[uri];
		void this.#seen?.acknowledge(uri).catch(() => undefined);
	}

	nameOf(item: StageItem): string {
		return item.name || this.titles[item.uri] || 'Untitled tile';
	}

	/** A slot's state, by gallery entry key. */
	stateOf(key: string): SlotState {
		return this.states[key] ?? IDLE;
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
		} else {
			this.#stop();
			this.index = i;
			this.position = i;
			this.settle();
		}
		this.#survey();
	}

	/**
	 * Reads the record of every tile on the page, a few at a time, so one its author has changed says
	 * so in the tabs before it's looked at (§5.6). Only records: nothing runs until it's in view, and
	 * the copy read is the one that runs then.
	 */
	#survey(): void {
		if (!this.#seen || this.#offline || this.#unsupported) return;
		// A tile already starting is checked as it loads.
		const queue = this.items.filter((it) => !this.#surveyed.has(it.key) && !this.#live.has(it.key));
		for (const it of queue) this.#surveyed.add(it.key);
		let next = 0;
		const work = async (): Promise<void> => {
			for (let item = queue[next++]; item; item = queue[next++]) {
				try {
					const tile = await this.#load(item.uri, item.key);
					this.#remember(item.uri, tile);
					this.#observe(item.uri, tile);
				} catch {
					// Its slot says why when it's shown; try again on the next visit.
					this.#surveyed.delete(item.key);
				}
			}
		};
		for (let n = 0; n < SURVEY_AT_ONCE; n++) void work();
	}

	/** What a tile's manifest says of it: its name, size and colour, for its card before and while it runs. */
	#remember(uri: string, tile: StageTile): void {
		const name = tile.manifest?.name;
		if (name && !this.titles[uri]) this.titles[uri] = name;
		const sizing = tile.manifest?.sizing;
		if (sizing && !this.sizings[uri]) this.sizings[uri] = sizing;
		const background = tile.manifest?.background_color;
		if (typeof background === 'string' && !this.backgrounds[uri]) this.backgrounds[uri] = background;
		if (!this.described[uri]) this.described[uri] = true;
	}

	/** Whether a tile's sizing is known: the directory lists it, or its manifest has been read (issue #7). */
	knowsSizing(item: StageItem): boolean {
		return item.preview !== null || item.sizing !== undefined || !!this.described[item.uri];
	}

	#observe(uri: string, tile: StageTile): void {
		const manifestCid = tile.manifestCid;
		if (!manifestCid || !this.#seen) return;
		this.#seen.observe(uri, manifestCid).then(
			(changed) => changed && (this.updated[uri] = true),
			() => undefined
		);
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
			// The point under the finger stays under it, whatever the widths of the cards it passes.
			const track = this.#track();
			this.position = rubberBand(track.toPosition(track.toPx(this.#dragFrom) - this.#tracker.dx), this.count);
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
					pitch: this.#track().stepAt(this.position),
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

	#track(): StripTrack {
		return new StripTrack(this.steps, this.pitch);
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

	/**
	 * No connection (§10): a tile that isn't running waits for one, saying so; one that is keeps
	 * running. When it comes back, those that waited or failed for want of it start again.
	 */
	setOffline(offline: boolean): void {
		if (offline === this.#offline) return;
		this.#offline = offline;
		for (const [key, state] of Object.entries(this.states)) {
			if (this.#live.has(key)) continue;
			const why = state.kind === 'error' ? state.reason : null;
			if (offline && why === 'unreachable') this.states[key] = OFFLINE_STATE;
			else if (!offline && (why === 'offline' || why === 'unreachable')) this.states[key] = IDLE;
		}
		if (!offline) {
			this.settle();
			this.#survey();
		}
	}

	retry(key: string): void {
		const item = this.items.find((it) => it.key === key);
		if (!item) return;
		const entry = this.#live.get(key);
		this.#teardown(key);
		this.#forget(key);
		this.states[key] = IDLE;
		const closed = entry?.tile ? entry.tile.close().catch(() => false) : Promise.resolve(true);
		void closed.then(() => {
			if (this.current?.key === key && !this.#live.has(key)) this.settle();
		});
	}

	/**
	 * Its author has published a new version (§5.5): every copy here starts again from the current
	 * record, and copies on other pages load it when next shown.
	 */
	reload(uri: string): void {
		this.#forgetUri(uri);
		for (const item of this.items) if (item.uri === uri) this.#surveyed.delete(item.key);
		delete this.titles[uri];
		delete this.sizings[uri];
		delete this.backgrounds[uri];
		delete this.described[uri];
		for (const item of this.items) if (item.uri === uri) this.retry(item.key);
	}

	/** Closes every live tile (the stage is going away). */
	/** Closes every live tile whose entry isn't in `keys` (removed from the gallery), so none runs on out of sight. */
	retain(keys: ReadonlySet<string>): void {
		for (const key of [...this.#live.keys()]) if (!keys.has(key)) this.#evict(key);
	}

	destroy(): void {
		this.#stop();
		for (const key of [...this.#live.keys()]) this.#evict(key);
	}

	setFrameSize(key: string, size: Size): void {
		const prev = this.frameSizes[key];
		if (prev && prev.width === size.width && prev.height === size.height) return;
		this.frameSizes[key] = { width: size.width, height: size.height };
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
		const { uri, key } = item;
		if (this.#unsupported) {
			this.states[key] = UNSUPPORTED_STATE;
			return;
		}
		if (this.#offline && !this.#live.has(key)) {
			this.states[key] = OFFLINE_STATE;
			return;
		}
		if (!this.#live.has(key) && this.stateOf(key).kind === 'error') return; // waits for retry
		for (const evicted of this.#pool.touch(key)) if (evicted !== key) this.#evict(evicted);
		if (this.#live.has(key)) return;
		const entry: Live = { tile: null, ac: new AbortController() };
		this.#live.set(key, entry);
		this.states[key] = LOADING;
		this.#load(uri, key).then(
			(tile) => {
				if (this.#live.get(key) !== entry) return;
				const host = this.#host();
				if (!host) return void this.#teardown(key);
				entry.tile = tile;
				this.#remember(uri, tile);
				this.#observe(uri, tile);
				const signal = entry.ac.signal;
				tile.addEventListener('load', () => (this.states[key] = LIVE), { signal });
				tile.addEventListener('error', (ev) => (this.states[key] = stateForTileError(ev)), { signal });
				tile.addEventListener('stopped', (ev) => (this.states[key] = stateForTileError(ev)), { signal });
				const frame = tile.renderContent();
				host.mount(key, frame, item.name || name || 'Tile');
				this.mounts++;
				const cleanup = this.#attach?.(tile, frame, item);
				if (cleanup) entry.cleanup = cleanup;
			},
			(error: unknown) => {
				if (this.#live.get(key) !== entry) return;
				this.#live.delete(key);
				this.#pool.delete(key);
				this.states[key] = this.#offline ? OFFLINE_STATE : stateForLoadError(error);
			}
		);
	}

	/** Takes a live tile's frame down without closing it. */
	#teardown(key: string): void {
		const entry = this.#live.get(key);
		if (!entry) return;
		this.#live.delete(key);
		entry.ac.abort();
		try {
			entry.cleanup?.();
		} catch {
			// a clean-up that throws still leaves the frame to be removed
		}
		this.#host()?.unmount(key);
		this.mounts++;
		delete this.frameSizes[key];
	}

	#evict(key: string): void {
		const entry = this.#live.get(key);
		this.#pool.delete(key);
		this.#teardown(key);
		void entry?.tile?.close().catch(() => false);
		this.states[key] = IDLE;
	}
}
