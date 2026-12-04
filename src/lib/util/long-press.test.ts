import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LongPress } from './long-press';

const touch = (x = 10, y = 10, pointerId = 1) => ({ pointerId, clientX: x, clientY: y, pointerType: 'touch', button: 0 });

describe('LongPress', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('fires after 500 ms of a still touch, at the press point', () => {
		const fire = vi.fn();
		const lp = new LongPress(fire);
		lp.down(touch(30, 40));
		vi.advanceTimersByTime(499);
		expect(fire).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(fire).toHaveBeenCalledWith(30, 40);
	});

	it('does not fire when the finger moves past the slop, lifts early, or is cancelled', () => {
		const fire = vi.fn();
		const lp = new LongPress(fire);
		lp.down(touch(10, 10));
		lp.move(touch(10, 25));
		vi.advanceTimersByTime(600);
		lp.down(touch());
		lp.up();
		vi.advanceTimersByTime(600);
		lp.down(touch());
		lp.cancel();
		vi.advanceTimersByTime(600);
		expect(fire).not.toHaveBeenCalled();
	});

	it('tolerates a small wobble', () => {
		const fire = vi.fn();
		const lp = new LongPress(fire);
		lp.down(touch(10, 10));
		lp.move(touch(14, 13));
		vi.advanceTimersByTime(500);
		expect(fire).toHaveBeenCalledOnce();
	});

	it('ignores the mouse: right-click is its context menu', () => {
		const fire = vi.fn();
		const lp = new LongPress(fire);
		lp.down({ ...touch(), pointerType: 'mouse' });
		vi.advanceTimersByTime(600);
		expect(fire).not.toHaveBeenCalled();
	});

	it('swallows the click that ends a long-press, once', () => {
		const lp = new LongPress(() => {});
		expect(lp.consumeClick()).toBe(false);
		lp.down(touch());
		vi.advanceTimersByTime(500);
		lp.up();
		expect(lp.consumeClick()).toBe(true);
		expect(lp.consumeClick()).toBe(false);
	});
});
