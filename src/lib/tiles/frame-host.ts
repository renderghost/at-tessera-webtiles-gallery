/**
 * The persistent frame layer. A live tile's iframe is appended once and from then on only
 * transformed, shown or hidden: moving an iframe in the DOM reloads it (spec §2, A1).
 */

export interface Placement {
	/** The centre of the tile's window, in the container's coordinates. */
	x: number;
	y: number;
	/** The tile's window: its card, under the card's bar (issue #7). */
	cardWidth: number;
	cardHeight: number;
	/** The size the tile runs at. Never scaled: centred on an axis it is smaller, scrolled on one it overflows. */
	frameWidth: number;
	frameHeight: number;
	/** The browser's scroll bar width: a frame that scrolls down loses that much width to it. */
	gutter?: number;
	visible: boolean;
	/** Only the current tile takes input; others sit under a shield. */
	interactive: boolean;
	dim: boolean;
}

export const DIM_OPACITY = 0.72;

interface Mounted {
	wrap: HTMLDivElement;
	view: HTMLDivElement;
	frame: HTMLIFrameElement;
	shield: HTMLDivElement;
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

export class FrameHost {
	#container: HTMLElement;
	#frames = new Map<string, Mounted>();

	constructor(container: HTMLElement) {
		this.#container = container;
	}

	mount(key: string, frame: HTMLIFrameElement, title: string): void {
		if (this.#frames.has(key)) return;
		const wrap = document.createElement('div');
		wrap.className = 'frame-wrap';
		wrap.dataset.key = key;
		Object.assign(wrap.style, {
			position: 'absolute',
			left: '0px',
			top: '0px',
			visibility: 'hidden',
			opacity: '0'
		});
		wrap.setAttribute('aria-hidden', 'true');
		wrap.setAttribute('inert', '');

		// The window: the frame scrolls in it on an axis it overflows. The shield sits beside it, so it covers
		// the whole window however far the frame has scrolled. Nothing here paints: the card's fill is drawn by
		// the slot beneath, so it shows around a smaller frame and never rims one that fills the card.
		const view = document.createElement('div');
		view.className = 'frame-view';
		Object.assign(view.style, { position: 'absolute', inset: '0', overflowX: 'hidden', overflowY: 'hidden', overscrollBehavior: 'contain' });

		frame.title = title;
		Object.assign(frame.style, { display: 'block', border: '0', width: '100%', height: '100%' });

		const shield = document.createElement('div');
		shield.className = 'frame-shield';
		// A tint too faint to see, as the loader's own shields use: a block that paints nothing lets a press
		// on a pointer that hasn't moved go straight to the frame under it (Chromium).
		Object.assign(shield.style, { position: 'absolute', inset: '0', pointerEvents: 'auto', backgroundColor: 'rgba(127,127,127,0.03)' });

		view.appendChild(frame);
		wrap.appendChild(view);
		wrap.appendChild(shield);
		this.#container.appendChild(wrap);
		this.#frames.set(key, { wrap, view, frame, shield });
	}

	place(key: string, p: Placement): void {
		const m = this.#frames.get(key);
		if (!m) return;
		const { wrap, view, frame } = m;
		const s = wrap.style;
		s.width = px(p.cardWidth);
		s.height = px(p.cardHeight);
		frame.style.width = px(p.frameWidth);
		frame.style.height = px(p.frameHeight);
		const overY = p.frameHeight > p.cardHeight + 0.5;
		const across = p.cardWidth - (overY ? (p.gutter ?? 0) : 0);
		const overX = p.frameWidth > across + 0.5;
		frame.style.marginLeft = px(overX ? 0 : Math.max(0, (across - p.frameWidth) / 2));
		frame.style.marginTop = px(overY ? 0 : Math.max(0, (p.cardHeight - p.frameHeight) / 2));
		view.style.overflowX = overX ? 'auto' : 'hidden';
		view.style.overflowY = overY ? 'auto' : 'hidden';
		s.transform = `translate(${px(p.x - p.cardWidth / 2)}, ${px(p.y - p.cardHeight / 2)})`;
		this.#show(m, p.visible, p.interactive, p.dim);
	}

	/** Takes a frame out of sight without resizing it: a tile off this page keeps its size and its scroll. */
	hide(key: string): void {
		const m = this.#frames.get(key);
		if (m) this.#show(m, false, false, true);
	}

	#show({ wrap, shield }: Mounted, visible: boolean, interactive: boolean, dim: boolean): void {
		const s = wrap.style;
		s.visibility = visible ? 'visible' : 'hidden';
		s.opacity = visible ? String(dim ? DIM_OPACITY : 1) : '0';
		if (visible) wrap.removeAttribute('aria-hidden');
		else wrap.setAttribute('aria-hidden', 'true');
		const live = visible && interactive;
		shield.style.pointerEvents = live ? 'none' : 'auto';
		if (live) wrap.removeAttribute('inert');
		else wrap.setAttribute('inert', '');
	}

	has(key: string): boolean {
		return this.#frames.has(key);
	}

	frameOf(key: string): HTMLIFrameElement | undefined {
		return this.#frames.get(key)?.frame;
	}

	unmount(key: string): void {
		const m = this.#frames.get(key);
		if (!m) return;
		m.wrap.remove();
		this.#frames.delete(key);
	}

	keys(): string[] {
		return [...this.#frames.keys()];
	}
}
