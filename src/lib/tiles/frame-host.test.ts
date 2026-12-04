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
	visible: true,
	interactive: true,
	dim: false,
	...over
});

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
		expect(parent?.parentElement).toBe(container);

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
		const wrap = frame.parentElement as HTMLElement;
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
		const shield = (frame.parentElement as HTMLElement).querySelector('.frame-shield') as HTMLElement;
		host.place('a', place({ interactive: false }));
		expect(shield.style.pointerEvents).toBe('auto');
		// It must paint something, however faint: an unpainted block lets an unmoved press through to the frame in Chromium.
		expect(shield.style.backgroundColor).toBe('rgba(127, 127, 127, 0.03)');
		expect(frame.parentElement?.hasAttribute('inert')).toBe(true);
		host.place('a', place({ interactive: true }));
		expect(shield.style.pointerEvents).toBe('none');
		expect(frame.parentElement?.hasAttribute('inert')).toBe(false);
	});

	it('hides and dims without removing', () => {
		const { host } = setup();
		const frame = document.createElement('iframe');
		host.mount('a', frame, 'Clock');
		const wrap = frame.parentElement as HTMLElement;
		host.place('a', place({ visible: false }));
		expect(wrap.style.visibility).toBe('hidden');
		expect(wrap.getAttribute('aria-hidden')).toBe('true');
		host.place('a', place({ dim: true }));
		expect(wrap.style.visibility).toBe('visible');
		expect(Number(wrap.style.opacity)).toBeLessThan(1);
		expect(wrap.hasAttribute('aria-hidden')).toBe(false);
		expect(frame.isConnected).toBe(true);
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
		expect(b.parentElement?.parentElement).toBe(container);
		host.place('a', place()); // a no-op, not a throw
	});
});
