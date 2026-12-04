/** Which tiles keep a live frame: the current tile plus the most recently visited (spec §6.4). */
export class LivePool {
	#max: number;
	#keys = new Set<string>();

	constructor(max = 3) {
		this.#max = Math.max(1, max);
	}

	/** Marks a key as just used; returns the keys evicted to stay within capacity, oldest first. */
	touch(key: string): string[] {
		this.#keys.delete(key);
		this.#keys.add(key);
		const evicted: string[] = [];
		for (const k of this.#keys) {
			if (this.#keys.size - evicted.length <= this.#max) break;
			evicted.push(k);
		}
		for (const k of evicted) this.#keys.delete(k);
		return evicted;
	}

	delete(key: string): void {
		this.#keys.delete(key);
	}

	has(key: string): boolean {
		return this.#keys.has(key);
	}

	keys(): string[] {
		return [...this.#keys];
	}
}
