/**
 * The persistent frame layer. A live tile's iframe is appended once and from then on only
 * transformed, shown or hidden: moving an iframe in the DOM reloads it (spec §2, A1).
 */

export interface Placement {
	/** Box centre, in the container's coordinates. */
	x: number;
	y: number;
	/** Box size on screen. */
	width: number;
	height: number;
	/** Tile pixels to screen pixels: view size × scale = box size. */
	scale: number;
	/** The size the tile itself is laid out at. */
	frameWidth: number;
	frameHeight: number;
	/** The box in the tile's own pixels: the window the frame is centred in, or scrolls in (§6.1). */
	viewWidth: number;
	viewHeight: number;
	scrolls: boolean;
	/** The bands' colour, above and below a frame shorter than its window. */
	background?: string;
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
			transformOrigin: 'center',
			visibility: 'hidden',
			opacity: '0'
		});
		wrap.setAttribute('aria-hidden', 'true');
		wrap.setAttribute('inert', '');

		// The window: the frame scrolls in it when taller. The shield sits beside it, so it covers the
		// whole window however far the frame has scrolled.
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
		s.width = px(p.viewWidth);
		s.height = px(p.viewHeight);
		// Only where there are bands: under a frame that fills its window it would rim the rounded corners.
		const bands = !p.scrolls && p.frameHeight < p.viewHeight - 0.5;
		if (p.background && bands) s.background = p.background;
		else s.removeProperty('background');
		frame.style.width = px(p.frameWidth);
		frame.style.height = px(p.frameHeight);
		frame.style.marginTop = px(p.scrolls ? 0 : Math.max(0, (p.viewHeight - p.frameHeight) / 2));
		view.style.overflowY = p.scrolls ? 'auto' : 'hidden';
		s.transform = `translate(${px(p.x - p.viewWidth / 2)}, ${px(p.y - p.viewHeight / 2)}) scale(${p.scale})`;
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
