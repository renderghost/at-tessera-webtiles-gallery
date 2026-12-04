/**
 * Drag to reorder (spec §5.4): a Svelte action on a list whose items carry `data-sort-id`.
 *
 * - A mouse drags once it has moved a few pixels; a click stays a click.
 * - A finger or pen must hold still first (`longPressMs`), then the item lifts: moving drags it,
 *   letting go without moving calls `onHold` (the context menu's cue on touch).
 * - The items never move in the DOM. A ghost follows the pointer, and the others slide aside by
 *   transform to preview where it will land (FLIP-style), so nothing is re-parented (A1).
 * - With `handle`, only a press on an item's handle drags it, and a finger drags at once: a
 *   handle means nothing else, so there's no hold to wait for.
 * - Let go outside the list and `onDrop` is asked first (dropping a tile on another page).
 * - Escape, or the browser taking the pointer back, cancels.
 */
import type { ActionReturn } from 'svelte/action';

export interface SortableOptions {
	/** The items' ids, in order: each item element carries the same id in `data-sort-id`. */
	items: () => string[];
	axis: 'x' | 'y';
	onMove: (id: string, toIndex: number) => void;
	/** How long a finger or pen holds still before the item lifts. */
	longPressMs?: number;
	/** A finger or pen held and let go without moving. */
	onHold?: (id: string, x: number, y: number) => void;
	/** Off, the list neither drags nor holds. */
	enabled?: boolean;
	/** A selector: only a press inside an item's handle starts a drag. */
	handle?: string;
	/** The pointer moved while dragging (to light up a drop target outside the list). */
	onDragOver?: (id: string, x: number, y: number) => void;
	/** Let go outside the list: true when the drop was taken, and the item doesn't also move. */
	onDrop?: (id: string, x: number, y: number) => boolean;
	/** A drag ended, however it ended. */
	onDragEnd?: () => void;
}

/** Where an item dragged from `from` lands: one place on for every other item's midpoint the pointer has passed. */
export function targetIndex(midpoints: number[], pointer: number, from: number): number {
	let index = 0;
	midpoints.forEach((mid, i) => {
		if (i !== from && mid < pointer) index++;
	});
	return Math.min(index, Math.max(0, midpoints.length - 1));
}

const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 400;

interface Press {
	id: string;
	el: HTMLElement;
	pointerId: number;
	touch: boolean;
	x: number;
	y: number;
	lifted: boolean;
	timer?: ReturnType<typeof setTimeout>;
}

interface Drag {
	order: string[];
	els: HTMLElement[];
	from: number;
	to: number;
	starts: number[];
	mids: number[];
	step: number;
	ghost: HTMLElement;
}

export function sortable(node: HTMLElement, initial: SortableOptions): ActionReturn<SortableOptions> {
	let opts = initial;
	let press: Press | null = null;
	let drag: Drag | null = null;

	const along = (e: { clientX: number; clientY: number }) => (opts.axis === 'x' ? e.clientX : e.clientY);

	function itemAt(target: EventTarget | null): HTMLElement | null {
		if (!(target instanceof Element)) return null;
		const from = opts.handle ? target.closest(opts.handle) : target;
		const el = from?.closest<HTMLElement>('[data-sort-id]') ?? null;
		// One of this list's own items: a list nested in an item has its own.
		return el && el.parentElement === node ? el : null;
	}

	const itemEl = (id: string) => node.querySelector<HTMLElement>(`:scope > [data-sort-id="${CSS.escape(id)}"]`);

	function onpointerdown(e: PointerEvent) {
		if (opts.enabled === false || press || (e.pointerType === 'mouse' && e.button !== 0)) return;
		if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
		const el = itemAt(e.target);
		const id = el?.dataset.sortId;
		if (!el || !id) return;
		const touch = e.pointerType !== 'mouse';
		const waits = touch && !opts.handle;
		press = { id, el, pointerId: e.pointerId, touch, x: e.clientX, y: e.clientY, lifted: !waits };
		// Released off the list before a drag began (and so before capture): the list never hears it.
		window.addEventListener('pointerup', onreleased);
		window.addEventListener('pointercancel', onreleased);
		if (waits) {
			press.timer = setTimeout(() => {
				if (!press) return;
				press.lifted = true;
				press.el.classList.add('sort-lifted');
			}, opts.longPressMs ?? LONG_PRESS_MS);
		}
	}

	/** A press the list didn't see end. It runs after the list's own handler, which has already ended any it saw. */
	function onreleased(e: PointerEvent) {
		if (press && e.pointerId === press.pointerId) reset();
	}

	function onpointermove(e: PointerEvent) {
		if (!press || e.pointerId !== press.pointerId) return;
		// A mouse with no button down isn't pressing, whatever was missed.
		if (e.pointerType === 'mouse' && e.buttons === 0) return reset();
		const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
		if (!press.lifted) {
			// A finger that moves before the item lifts is scrolling, not dragging.
			if (moved > TOUCH_SLOP) reset();
			return;
		}
		if (!drag) {
			if (moved < (press.touch ? TOUCH_SLOP : MOUSE_SLOP)) return;
			begin(e);
		}
		if (drag) {
			update(e);
			opts.onDragOver?.(press!.id, e.clientX, e.clientY);
		}
	}

	function begin(e: PointerEvent) {
		if (!press) return;
		const order = opts.items();
		const els = order.map(itemEl);
		const from = order.indexOf(press.id);
		if (from < 0 || els.some((el) => !el)) return reset();
		const rects = (els as HTMLElement[]).map((el) => el.getBoundingClientRect());
		const start = (r: DOMRect) => (opts.axis === 'x' ? r.left : r.top);
		const size = (r: DOMRect) => (opts.axis === 'x' ? r.width : r.height);
		const gap = rects.length > 1 ? Math.max(0, start(rects[1]) - (start(rects[0]) + size(rects[0]))) : 0;

		const source = rects[from];
		const ghost = press.el.cloneNode(true) as HTMLElement;
		ghost.removeAttribute('id');
		ghost.removeAttribute('data-sort-id');
		ghost.setAttribute('aria-hidden', 'true');
		ghost.classList.add('sort-ghost');
		Object.assign(ghost.style, {
			position: 'fixed',
			left: `${source.left}px`,
			top: `${source.top}px`,
			width: `${source.width}px`,
			height: `${source.height}px`,
			margin: '0',
			listStyle: 'none',
			zIndex: '60',
			pointerEvents: 'none',
			boxShadow: 'var(--shadow-lift)',
			transition: 'none'
		});
		// Inside a modal dialog, the ghost must be too: anything outside sits beneath it.
		(node.closest('dialog') ?? document.body).appendChild(ghost);
		try {
			node.setPointerCapture(press.pointerId);
		} catch {
			// a pointer the page no longer has: the next move or up ends it
		}
		node.classList.add('sorting');
		press.el.classList.add('sort-source');
		for (const el of els as HTMLElement[]) el.style.transition = 'transform var(--dur-quick, 150ms) var(--ease-settle, ease)';
		drag = {
			order,
			els: els as HTMLElement[],
			from,
			to: from,
			starts: rects.map(start),
			mids: rects.map((r) => start(r) + size(r) / 2),
			step: size(source) + gap,
			ghost
		};
		window.addEventListener('keydown', onkeydown, true);
		void e;
	}

	function update(e: PointerEvent) {
		if (!press || !drag) return;
		const delta = along(e) - (opts.axis === 'x' ? press.x : press.y);
		drag.ghost.style.transform = opts.axis === 'x' ? `translateX(${delta}px)` : `translateY(${delta}px)`;
		const to = targetIndex(drag.mids, drag.mids[drag.from] + delta, drag.from);
		if (to === drag.to) return;
		drag.to = to;
		const { from, step } = drag;
		drag.els.forEach((el, i) => {
			let shift = 0;
			if (i === from) shift = drag!.starts[to] - drag!.starts[from];
			else if (from < to && i > from && i <= to) shift = -step;
			else if (to < from && i >= to && i < from) shift = step;
			el.style.transform = shift ? (opts.axis === 'x' ? `translateX(${shift}px)` : `translateY(${shift}px)`) : '';
		});
	}

	function onpointerup(e: PointerEvent) {
		if (!press || e.pointerId !== press.pointerId) return;
		const done = press;
		const moved = drag ? { id: done.id, from: drag.from, to: drag.to } : null;
		const r = node.getBoundingClientRect();
		const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
		reset();
		if (moved) {
			swallowClick();
			if (outside && opts.onDrop?.(moved.id, e.clientX, e.clientY)) return;
			if (moved.to !== moved.from) opts.onMove(moved.id, moved.to);
		} else if (done.touch && done.lifted) {
			swallowClick();
			opts.onHold?.(done.id, done.x, done.y);
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		swallowClick();
		reset();
	}

	/** Once a press has dragged or held, the click it ends with selects nothing. */
	function swallowClick() {
		const stop = (ev: Event) => {
			ev.preventDefault();
			ev.stopPropagation();
		};
		node.addEventListener('click', stop, { capture: true, once: true });
		setTimeout(() => node.removeEventListener('click', stop, { capture: true }), 400);
	}

	/** While an item is lifted, a finger moving drags it rather than scrolling the list. */
	function ontouchmove(e: TouchEvent) {
		if (press?.lifted && press.touch) e.preventDefault();
	}

	/** A held touch opens the OS menu on some systems: the list has its own. */
	function oncontextmenu(e: Event) {
		if (press?.touch) e.preventDefault();
	}

	function reset() {
		if (press?.timer) clearTimeout(press.timer);
		press?.el.classList.remove('sort-lifted', 'sort-source');
		if (drag) {
			drag.ghost.remove();
			for (const el of drag.els) {
				el.style.transform = '';
				el.style.transition = '';
			}
			window.removeEventListener('keydown', onkeydown, true);
		}
		const dragged = !!drag;
		window.removeEventListener('pointerup', onreleased);
		window.removeEventListener('pointercancel', onreleased);
		node.classList.remove('sorting');
		press = null;
		drag = null;
		if (dragged) opts.onDragEnd?.();
	}

	node.addEventListener('pointerdown', onpointerdown);
	node.addEventListener('pointermove', onpointermove);
	node.addEventListener('pointerup', onpointerup);
	node.addEventListener('pointercancel', reset);
	// Only the list's own capture ending counts: a touched button's implicit capture ends (and bubbles) when the list takes over.
	const onlost = (e: PointerEvent) => {
		if (e.target === node && drag) reset();
	};
	node.addEventListener('lostpointercapture', onlost);
	node.addEventListener('touchmove', ontouchmove, { passive: false });
	node.addEventListener('contextmenu', oncontextmenu, true);

	return {
		update(next) {
			opts = next;
			if (opts.enabled === false) reset();
		},
		destroy() {
			reset();
			node.removeEventListener('pointerdown', onpointerdown);
			node.removeEventListener('pointermove', onpointermove);
			node.removeEventListener('pointerup', onpointerup);
			node.removeEventListener('pointercancel', reset);
			node.removeEventListener('lostpointercapture', onlost);
			node.removeEventListener('touchmove', ontouchmove);
			node.removeEventListener('contextmenu', oncontextmenu, true);
		}
	};
}
