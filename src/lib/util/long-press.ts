/** A touch or pen held still for `ms` (spec §5.4: long-press opens the context menu). The mouse has right-click instead. */
interface PointerLike {
	pointerId: number;
	clientX: number;
	clientY: number;
	pointerType: string;
	button: number;
}

export const LONG_PRESS_MS = 500;
const SLOP = 8;

export class LongPress {
	#timer: ReturnType<typeof setTimeout> | null = null;
	#start: { id: number; x: number; y: number } | null = null;
	#fired = false;

	constructor(
		private onFire: (x: number, y: number) => void,
		private ms = LONG_PRESS_MS
	) {}

	down(e: PointerLike): void {
		this.cancel();
		this.#fired = false;
		if (e.pointerType === 'mouse' || e.button !== 0) return;
		this.#start = { id: e.pointerId, x: e.clientX, y: e.clientY };
		const { x, y } = this.#start;
		this.#timer = setTimeout(() => {
			this.#timer = null;
			this.#fired = true;
			this.onFire(x, y);
		}, this.ms);
	}

	move(e: PointerLike): void {
		if (!this.#start || e.pointerId !== this.#start.id) return;
		if (Math.hypot(e.clientX - this.#start.x, e.clientY - this.#start.y) > SLOP) this.cancel();
	}

	up(): void {
		this.cancel();
	}

	cancel(): void {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
		this.#start = null;
	}

	/** True once after a long-press fired: the click that follows it should do nothing. */
	consumeClick(): boolean {
		const fired = this.#fired;
		this.#fired = false;
		return fired;
	}
}
