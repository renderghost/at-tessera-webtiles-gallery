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
	/** frame size × scale = box size. */
	scale: number;
	/** The size the tile itself is laid out at. */
	frameWidth: number;
	frameHeight: number;
	visible: boolean;
	/** Only the current tile takes input; others sit under a shield. */
	interactive: boolean;
	dim: boolean;
}

export const DIM_OPACITY = 0.72;

interface Mounted {
	wrap: HTMLDivElement;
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

		frame.title = title;
		Object.assign(frame.style, { display: 'block', border: '0', width: '100%', height: '100%' });

		const shield = document.createElement('div');
		shield.className = 'frame-shield';
		// A tint too faint to see, as the loader's own shields use: a block that paints nothing lets a press
		// on a pointer that hasn't moved go straight to the frame under it (Chromium).
		Object.assign(shield.style, { position: 'absolute', inset: '0', pointerEvents: 'auto', backgroundColor: 'rgba(127,127,127,0.03)' });

		wrap.appendChild(frame);
		wrap.appendChild(shield);
		this.#container.appendChild(wrap);
		this.#frames.set(key, { wrap, frame, shield });
	}

	place(key: string, p: Placement): void {
		const m = this.#frames.get(key);
		if (!m) return;
		const { wrap, frame, shield } = m;
		const s = wrap.style;
		s.width = px(p.frameWidth);
		s.height = px(p.frameHeight);
		frame.style.width = px(p.frameWidth);
		frame.style.height = px(p.frameHeight);
		s.transform = `translate(${px(p.x - p.frameWidth / 2)}, ${px(p.y - p.frameHeight / 2)}) scale(${p.scale})`;
		s.visibility = p.visible ? 'visible' : 'hidden';
		s.opacity = p.visible ? String(p.dim ? DIM_OPACITY : 1) : '0';
		if (p.visible) wrap.removeAttribute('aria-hidden');
		else wrap.setAttribute('aria-hidden', 'true');
		const live = p.visible && p.interactive;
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
