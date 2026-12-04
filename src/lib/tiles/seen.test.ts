import { describe, expect, it } from 'vitest';
import { SeenStore, type SeenKv } from './seen';

function memoryKv(): SeenKv {
	const map = new Map<string, unknown>();
	return { get: async <T>(k: string) => map.get(k) as T | undefined, set: async (k, v) => void map.set(k, v) };
}

const URI = 'at://did:plc:bob/ing.dasl.masl/3counter00001';

describe('SeenStore', () => {
	it('first sighting silent', async () => {
		const seen = new SeenStore(memoryKv());
		expect(await seen.observe(URI, 'bafyA')).toBe(false);
		expect(await seen.observe(URI, 'bafyA')).toBe(false);
	});

	it('change detected once', async () => {
		const seen = new SeenStore(memoryKv());
		await seen.observe(URI, 'bafyA');
		expect(await seen.observe(URI, 'bafyB')).toBe(true);
		await seen.acknowledge(URI);
		expect(await seen.observe(URI, 'bafyB')).toBe(false);
		// Another tile's history is its own.
		expect(await seen.observe('at://did:plc:bob/ing.dasl.masl/3other', 'bafyB')).toBe(false);
	});

	it('acknowledge clears', async () => {
		const kv = memoryKv();
		await new SeenStore(kv).observe(URI, 'bafyA');
		await new SeenStore(kv).observe(URI, 'bafyB');
		// Not looked at yet: still news, on this visit and the next.
		expect(await new SeenStore(kv).observe(URI, 'bafyB')).toBe(true);
		await new SeenStore(kv).acknowledge(URI);
		expect(await new SeenStore(kv).observe(URI, 'bafyB')).toBe(false);
		// And a later change is news again.
		expect(await new SeenStore(kv).observe(URI, 'bafyC')).toBe(true);
	});
});
