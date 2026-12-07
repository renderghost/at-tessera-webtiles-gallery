import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameHost, type Placement } from './frame-host';

const place = (over: Partial<Placement> = {}): Placement => ({
	x: 400,
	y: 300,
	cardWidth: 600,
	cardHeight: 800,
	frameWidth: 600,
	frameHeight: 800,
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
			host.place('a', place({ x: i * 13, frameWidth: 300 + i * 20, interactive: i % 2 === 0, visible: i % 5 !== 0, dim: i % 3 === 0 }));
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

	it('titles the frame and puts the card on its centre, at scale 1', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		host.place('a', place());
		const wrap = wrapOf(frame);
		expect(frame.title).toBe('Clock');
		expect(wrap.style.transform).toBe('translate(100px, -100px)');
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

	it('centres a frame smaller than its card on both axes, with nothing to scroll', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Kanpai');
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 360, frameHeight: 300 }));
		const view = viewOf(frame);
		expect(frame.style.width).toBe('360px');
		expect(frame.style.height).toBe('300px');
		expect(frame.style.marginLeft).toBe('430px');
		expect(frame.style.marginTop).toBe('200px');
		expect(view.style.overflowX).toBe('hidden');
		expect(view.style.overflowY).toBe('hidden');
	});

	it('scrolls each axis a frame overflows, from its start', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'EPO timeline');
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 720, frameHeight: 1100 }));
		const view = viewOf(frame);
		expect(view.style.overflowY).toBe('auto');
		expect(view.style.overflowX).toBe('hidden');
		expect(view.style.overscrollBehavior).toBe('contain');
		expect(frame.style.marginTop).toBe('0px');
		expect(frame.style.marginLeft).toBe('250px');
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 1600, frameHeight: 1000 }));
		expect([view.style.overflowX, view.style.overflowY]).toEqual(['auto', 'auto']);
		expect([frame.style.marginLeft, frame.style.marginTop]).toEqual(['0px', '0px']);
	});

	it('lets a tall frame scroll sideways too when the scroll bar would cover its edge', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Wide and tall');
		const view = viewOf(frame);
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 1210, frameHeight: 1400, gutter: 15 }));
		expect([view.style.overflowX, view.style.overflowY]).toEqual(['auto', 'auto']);
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 1200, frameHeight: 1400, gutter: 15 }));
		expect(view.style.overflowX).toBe('hidden');
		expect(frame.style.marginLeft).toBe('2.5px'); // centred in what the scroll bar leaves
		host.place('a', place({ cardWidth: 1220, cardHeight: 700, frameWidth: 1210, frameHeight: 600, gutter: 15 }));
		expect(view.style.overflowX).toBe('hidden');
	});

	it('paints nothing itself: the card\'s fill shows through from the slot beneath', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Small');
		host.place('a', place({ frameWidth: 300, frameHeight: 200 }));
		expect(wrapOf(frame).style.background).toBe('');
		expect(viewOf(frame).style.background).toBe('');
	});

	it('hides a frame without resizing it, so a tile off the page keeps its size and scroll', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Tall');
		host.place('a', place({ frameWidth: 400, frameHeight: 1336 }));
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
