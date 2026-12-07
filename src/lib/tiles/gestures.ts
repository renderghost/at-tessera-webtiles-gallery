/** Carousel gesture physics: drags, flicks, rubber-banding and trackpad wheel steps. */

const AXIS_LOCK_PX = 8;
const VELOCITY_WINDOW_MS = 100;
const PROJECT_MS = 180;
const FLICK_VELOCITY = 0.45;
const RUBBER = 0.35;

interface Sample {
	x: number;
	y: number;
	t: number;
}

export class DragTracker {
	#samples: Sample[] = [];
	#origin: Sample = { x: 0, y: 0, t: 0 };
	#axis: 'x' | 'y' | null = null;

	start(x: number, y: number, t: number): void {
		this.#origin = { x, y, t };
		this.#samples = [this.#origin];
		this.#axis = null;
	}

	move(x: number, y: number, t: number): void {
		this.#samples.push({ x, y, t });
		// Keep a little more than the velocity window.
		while (this.#samples.length > 2 && t - this.#samples[0].t > VELOCITY_WINDOW_MS * 3) this.#samples.shift();
		if (!this.#axis && Math.max(Math.abs(this.dx), Math.abs(this.dy)) >= AXIS_LOCK_PX) {
			this.#axis = Math.abs(this.dx) >= Math.abs(this.dy) ? 'x' : 'y';
		}
	}

	get #last(): Sample {
		return this.#samples[this.#samples.length - 1] ?? this.#origin;
	}

	get dx(): number {
		return this.#last.x - this.#origin.x;
	}

	get dy(): number {
		return this.#last.y - this.#origin.y;
	}

	/** Horizontal velocity in px/ms over the last 100 ms (0 if there is too little to tell). */
	velocityX(): number {
		const last = this.#last;
		const recent = this.#samples.filter((s) => last.t - s.t <= VELOCITY_WINDOW_MS);
		if (recent.length < 2) return 0;
		const first = recent[0];
		const dt = last.t - first.t;
		return dt > 0 ? (last.x - first.x) / dt : 0;
	}

	axis(): 'x' | 'y' | null {
		return this.#axis;
	}
}

/** Damps movement past either end of the strip. */
export function rubberBand(position: number, n: number): number {
	const end = Math.max(0, n - 1);
	if (position < 0) return position * RUBBER;
	if (position > end) return end + (position - end) * RUBBER;
	return position;
}

/** Where a released drag settles: its projected landing slot, at least one step for a flick, within range. */
export function pickTarget(o: { start: number; position: number; velocityX: number; pitch: number; n: number }): number {
	if (o.n <= 0) return 0;
	const v = Number.isFinite(o.velocityX) ? o.velocityX : 0;
	const pitch = Number.isFinite(o.pitch) && o.pitch > 0 ? o.pitch : 1;
	const position = Number.isFinite(o.position) ? o.position : o.start;
	let target = Math.round(position - (v * PROJECT_MS) / pitch);
	if (Math.abs(v) > FLICK_VELOCITY && target === o.start) target = o.start - Math.sign(v);
	return Math.min(Math.max(target, 0), o.n - 1);
}

/** Turns a stream of horizontal wheel deltas (a trackpad swipe and its momentum) into single steps. */
export class WheelStepper {
	#threshold: number;
	#quietMs: number;
	#acc = 0;
	#lastT = -Infinity;
	#locked = false;

	constructor(opts: { threshold?: number; quietMs?: number } = {}) {
		this.#threshold = opts.threshold ?? 60;
		this.#quietMs = opts.quietMs ?? 160;
	}

	push(deltaX: number, deltaY: number, t: number): -1 | 0 | 1 {
		const quiet = t - this.#lastT > this.#quietMs;
		this.#lastT = t;
		if (quiet) {
			this.#locked = false;
			this.#acc = 0;
		}
		if (this.#locked) return 0;
		if (Math.abs(deltaY) > Math.abs(deltaX)) return 0;
		this.#acc += deltaX;
		if (Math.abs(this.#acc) < this.#threshold) return 0;
		const step = this.#acc > 0 ? 1 : -1;
		this.#acc = 0;
		this.#locked = true;
		return step;
	}
}

/**
 * Converts between a position along the strip and its offset in pixels, step by step: neighbouring cards are
 * different distances apart when their widths differ (issue #7). `steps[i]` is the distance from slot i's centre
 * to slot i + 1's. Past either end it runs on at that end's step; with fewer than two slots, at `fallback`.
 */
export class StripTrack {
	#steps: number[];
	#starts: number[];
	#fallback: number;

	constructor(steps: number[], fallback: number) {
		const ok = (n: number) => Number.isFinite(n) && n > 0;
		this.#fallback = ok(fallback) ? fallback : 1;
		this.#steps = steps.map((s) => (ok(s) ? s : this.#fallback));
		this.#starts = [0];
		for (const s of this.#steps) this.#starts.push(this.#starts[this.#starts.length - 1] + s);
	}

	/** The length of the step a position is in (the end step, past either end). */
	stepAt(position: number): number {
		const n = this.#steps.length;
		if (n === 0) return this.#fallback;
		const k = Math.min(Math.max(Math.floor(position), 0), n - 1);
		return this.#steps[k];
	}

	toPx(position: number): number {
		const n = this.#steps.length;
		if (n === 0) return position * this.#fallback;
		const k = Math.min(Math.max(Math.floor(position), 0), n - 1);
		return this.#starts[k] + (position - k) * this.#steps[k];
	}

	toPosition(px: number): number {
		const n = this.#steps.length;
		if (n === 0) return px / this.#fallback;
		let k = 0;
		while (k < n - 1 && px >= this.#starts[k + 1]) k++;
		return k + (px - this.#starts[k]) / this.#steps[k];
	}
}
