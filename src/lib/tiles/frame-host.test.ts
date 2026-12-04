import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameHost, type Placement } from './frame-host';

const place = (over: Partial<Placement> = {}): Placement => ({
	x: 400,
	y: 300,
	width: 300,
	height: 400,
	scale: 0.5,
	frameWidth: 600,
	frameHeight: 800,
	viewWidth: 600,
	viewHeight: 800,
	scrolls: false,
	visible: true,
	interactive: true,
	dim: false,
	...over
});

const wrapOf = (frame: HTMLIFrameElement) => frame.closest('.frame-wrap') as HTMLElement;
const viewOf = (frame: HTMLIFrameElement) => frame.closest('.frame-view') as HTMLElement;

function setup() {
	const container = document.createElement('div');
	document.body.append(container);
	const host = new FrameHost(container);
	return { container, host };
}

afterEach(() => {
	vi.restoreAllMocks();
	document.body.innerHTML = '';
});

describe('FrameHost', () => {
	it('mounts a wrapper once and never moves the frame while placing it', () => {
		const { container, host } = setup();
		const append = vi.spyOn(Node.prototype, 'appendChild');
		const insert = vi.spyOn(Node.prototype, 'insertBefore');
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		const appendsAfterMount = append.mock.calls.length;
		const insertsAfterMount = insert.mock.calls.length;
		expect(append.mock.calls.filter(([n]) => n === frame)).toHaveLength(1);
		const parent = frame.parentElement;
		expect(parent).toBe(viewOf(frame));
		expect(wrapOf(frame).parentElement).toBe(container);

		for (let i = 0; i < 50; i++) {
			host.place('a', place({ x: i * 13, scale: 0.4 + (i % 7) / 10, interactive: i % 2 === 0, visible: i % 5 !== 0, dim: i % 3 === 0 }));
			expect(frame.parentElement).toBe(parent);
		}
		expect(append.mock.calls.length).toBe(appendsAfterMount);
		expect(insert.mock.calls.length).toBe(insertsAfterMount);
		expect(container.children).toHaveLength(1);
	});

	it('ignores a second mount for the same key', () => {
		const { container, host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		host.mount('a', document.createElement('iframe'), 'Other');
		expect(container.querySelectorAll('iframe')).toHaveLength(1);
		expect(container.querySelector('iframe')).toBe(frame);
	});

	it('titles the frame and positions the wrapper around the box centre', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		host.place('a', place());
		const wrap = wrapOf(frame);
		expect(frame.title).toBe('Clock');
		expect(wrap.style.transform).toBe('translate(100px, -100px) scale(0.5)');
		expect(wrap.style.width).toBe('600px');
		expect(wrap.style.height).toBe('800px');
		expect(frame.style.width).toBe('600px');
		expect(frame.style.height).toBe('800px');
	});

	it('shields a frame that is not interactive', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		const shield = wrapOf(frame).querySelector('.frame-shield') as HTMLElement;
		host.place('a', place({ interactive: false }));
		expect(shield.style.pointerEvents).toBe('auto');
		// It must paint something, however faint: an unpainted block lets an unmoved press through to the frame in Chromium.
		expect(shield.style.backgroundColor).toBe('rgba(127, 127, 127, 0.03)');
		expect(wrapOf(frame).hasAttribute('inert')).toBe(true);
		host.place('a', place({ interactive: true }));
		expect(shield.style.pointerEvents).toBe('none');
		expect(wrapOf(frame).hasAttribute('inert')).toBe(false);
	});

	it('hides and dims without removing', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		const wrap = wrapOf(frame);
		host.place('a', place({ visible: false }));
		expect(wrap.style.visibility).toBe('hidden');
		expect(wrap.getAttribute('aria-hidden')).toBe('true');
		host.place('a', place({ dim: true }));
		expect(wrap.style.visibility).toBe('visible');
		expect(Number(wrap.style.opacity)).toBeLessThan(1);
		expect(wrap.hasAttribute('aria-hidden')).toBe(false);
		expect(frame.isConnected).toBe(true);
	});

	it('sizes the window as the box in the tile’s pixels, and centres a shorter frame on its band colour', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Six Count');
		host.place('a', place({ x: 800, y: 460, width: 644, height: 920, scale: 1.15, frameWidth: 560, frameHeight: 400, viewWidth: 560, viewHeight: 800, background: 'rgb(20, 30, 40)' }));
		const wrap = wrapOf(frame);
		const view = viewOf(frame);
		expect(wrap.style.width).toBe('560px');
		expect(wrap.style.height).toBe('800px');
		expect(wrap.style.transform).toBe('translate(520px, 60px) scale(1.15)');
		expect(wrap.style.background).toBe('rgb(20, 30, 40)');
		expect(frame.style.width).toBe('560px');
		expect(frame.style.height).toBe('400px');
		expect(frame.style.marginTop).toBe('200px');
		expect(view.style.overflowY).toBe('hidden');
	});

	it('scrolls a taller frame inside its window', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Picture Tune');
		host.place('a', place({ scale: 1.15, frameWidth: 400, frameHeight: 1336, viewWidth: 400, viewHeight: 800, scrolls: true }));
		const view = viewOf(frame);
		expect(view.style.overflowY).toBe('auto');
		expect(view.style.overflowX).toBe('hidden');
		expect(view.style.overscrollBehavior).toBe('contain');
		expect(frame.style.marginTop).toBe('0px');
		host.place('a', place({ frameWidth: 400, frameHeight: 600, viewWidth: 400, viewHeight: 800, scrolls: false }));
		expect(view.style.overflowY).toBe('hidden');
		expect(frame.style.marginTop).toBe('100px');
	});

	it('paints the band colour only where there are bands, so it never rims a frame that fills its window', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Tall');
		const wrap = wrapOf(frame);
		host.place('a', place({ frameWidth: 400, frameHeight: 1336, viewWidth: 400, viewHeight: 800, scrolls: true, background: '#20183a' }));
		expect(wrap.style.background).toBe('');
		host.place('a', place({ frameWidth: 600, frameHeight: 800, viewWidth: 600, viewHeight: 800, background: '#20183a' }));
		expect(wrap.style.background).toBe('');
		host.place('a', place({ frameWidth: 600, frameHeight: 400, viewWidth: 600, viewHeight: 800, background: '#20183a' }));
		expect(wrap.style.background).not.toBe('');
	});

	it('hides a frame without resizing it, so a tile off the page keeps its size and scroll', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Tall');
		host.place('a', place({ frameWidth: 400, frameHeight: 1336, viewWidth: 400, viewHeight: 800, scrolls: true }));
		const wrap = wrapOf(frame);
		const before = { w: wrap.style.width, h: wrap.style.height, fw: frame.style.width, fh: frame.style.height, o: viewOf(frame).style.overflowY };
		host.hide('a');
		expect({ w: wrap.style.width, h: wrap.style.height, fw: frame.style.width, fh: frame.style.height, o: viewOf(frame).style.overflowY }).toEqual(before);
		expect(wrap.style.visibility).toBe('hidden');
		expect(wrap.getAttribute('aria-hidden')).toBe('true');
		expect(wrap.hasAttribute('inert')).toBe(true);
		expect((wrap.querySelector('.frame-shield') as HTMLElement).style.pointerEvents).toBe('auto');
		host.hide('b'); // a no-op, not a throw
	});

	it('shields the whole window, not the content scrolled inside it', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Picture Tune');
		const shield = wrapOf(frame).querySelector('.frame-shield') as HTMLElement;
		expect(shield.parentElement).toBe(wrapOf(frame));
		expect(viewOf(frame).contains(shield)).toBe(false);
	});

	it('unmounts only the named frame', () => {
		const { container, host } = setup();
		const a = document.createElement('iframe');
		const b = document.createElement('iframe');
		host.mount('a', a, 'A');
		host.mount('b', b, 'B');
		host.unmount('a');
		expect(host.has('a')).toBe(false);
		expect(host.has('b')).toBe(true);
		expect(host.keys()).toEqual(['b']);
		expect(a.isConnected).toBe(false);
		expect(wrapOf(b).parentElement).toBe(container);
		host.place('a', place()); // a no-op, not a throw
	});
});
