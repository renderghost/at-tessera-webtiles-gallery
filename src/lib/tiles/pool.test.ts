import { describe, expect, it } from 'vitest';
import { LivePool } from './pool';

describe('LivePool', () => {
	it('evicts the least recently used key once over capacity', () => {
		const pool = new LivePool(3);
		expect(pool.touch('a')).toEqual([]);
		expect(pool.touch('b')).toEqual([]);
		expect(pool.touch('c')).toEqual([]);
		expect(pool.touch('d')).toEqual(['a']);
		expect(pool.keys()).toEqual(['b', 'c', 'd']);
	});

	it('refreshes a key that is touched again', () => {
		const pool = new LivePool(3);
		pool.touch('a');
		pool.touch('b');
		pool.touch('c');
		pool.touch('a');
		expect(pool.touch('d')).toEqual(['b']);
		expect(pool.has('a')).toBe(true);
		expect(pool.has('b')).toBe(false);
	});

	it('forgets deleted keys', () => {
		const pool = new LivePool(2);
		pool.touch('a');
		pool.touch('b');
		pool.delete('a');
		expect(pool.touch('c')).toEqual([]);
		expect(pool.keys()).toEqual(['b', 'c']);
	});

	it('never holds more than its capacity across random sequences', () => {
		let seed = 7;
		const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
		for (let run = 0; run < 10; run++) {
			const pool = new LivePool(3);
			const live = new Set<string>();
			for (let step = 0; step < 200; step++) {
				const key = `k${Math.floor(rand() * 8)}`;
				if (rand() < 0.2) {
					pool.delete(key);
					live.delete(key);
				} else {
					live.add(key);
					for (const evicted of pool.touch(key)) live.delete(evicted);
				}
				expect(pool.keys().length).toBeLessThanOrEqual(3);
				expect([...live].sort()).toEqual([...pool.keys()].sort());
			}
		}
	});
});
