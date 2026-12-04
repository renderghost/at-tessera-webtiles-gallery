import { describe, expect, it, vi } from 'vitest';
import { suggestAccounts } from './typeahead';

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const urlOf = (input: RequestInfo | URL) => new URL(input instanceof Request ? input.url : input.toString());

const ALICE = {
	did: 'did:plc:aliceaaaaaaaaaaaaaaaaaaa',
	handle: 'alice.bsky.social',
	displayName: 'Alice',
	avatar: 'https://cdn.bsky.app/img/avatar/plain/did:plc:aliceaaaaaaaaaaaaaaaaaaa/bafkreia@jpeg'
};

describe('suggestAccounts', () => {
	it('asks the public AppView for a few accounts matching what was typed, without the @', async () => {
		const fetchFn = vi.fn(async (_input: RequestInfo | URL) => json({ actors: [ALICE] }));
		const found = await suggestAccounts('  @Ali ', { fetch: fetchFn as typeof fetch });
		const url = urlOf(fetchFn.mock.calls[0][0]);
		expect(url.origin + url.pathname).toBe('https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead');
		expect(url.searchParams.get('q')).toBe('ali');
		expect(url.searchParams.get('limit')).toBe('6');
		expect(found).toEqual([{ did: ALICE.did, handle: ALICE.handle, displayName: 'Alice', avatar: ALICE.avatar }]);
	});

	it('asks nothing for fewer than two characters, or for a DID or an address', async () => {
		const fetchFn = vi.fn(async () => json({ actors: [ALICE] }));
		for (const q of ['', ' ', '@', 'a', '@a', 'did:plc:alice', 'https://bsky.app/profile/alice']) {
			expect(await suggestAccounts(q, { fetch: fetchFn as typeof fetch })).toEqual([]);
		}
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('keeps only well-formed accounts, once each', async () => {
		const fetchFn = vi.fn(async () =>
			json({
				actors: [
					ALICE,
					ALICE,
					{ did: 'did:plc:bobbbbbbbbbbbbbbbbbbbbbb', handle: 'handle.invalid', displayName: 'Lost' },
					{ did: 'not-a-did', handle: 'carol.example' },
					{ did: 'did:plc:daveeeeeeeeeeeeeeeeeeeee', handle: 'not a handle' },
					{ did: 'did:web:erin.example', handle: 'Erin.Example', displayName: '   ', avatar: 'http://insecure.example/a.jpg' },
					null,
					'nonsense'
				]
			})
		);
		const found = await suggestAccounts('al', { fetch: fetchFn as typeof fetch });
		expect(found).toEqual([
			{ did: ALICE.did, handle: ALICE.handle, displayName: 'Alice', avatar: ALICE.avatar },
			{ did: 'did:web:erin.example', handle: 'erin.example', displayName: undefined, avatar: undefined }
		]);
	});

	it('a long display name is cut short', async () => {
		const fetchFn = vi.fn(async () => json({ actors: [{ ...ALICE, displayName: 'A'.repeat(200) }] }));
		const [found] = await suggestAccounts('al', { fetch: fetchFn as typeof fetch });
		expect(found.displayName).toHaveLength(64);
	});

	it('a failed or odd answer is no suggestions', async () => {
		for (const res of [json({ error: 'InternalServerError' }, 500), json({ actors: 'x' }), new Response('<html>')]) {
			expect(await suggestAccounts('al', { fetch: vi.fn(async () => res) as typeof fetch })).toEqual([]);
		}
		const offline = vi.fn(async () => {
			throw new TypeError('Failed to fetch');
		});
		expect(await suggestAccounts('al', { fetch: offline as typeof fetch })).toEqual([]);
	});

	it('passes the signal on, so a newer keystroke can cancel an older question', async () => {
		const ac = new AbortController();
		const fetchFn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			expect(init?.signal).toBe(ac.signal);
			return json({ actors: [] });
		});
		await suggestAccounts('al', { fetch: fetchFn as typeof fetch, signal: ac.signal });
		expect(fetchFn).toHaveBeenCalledOnce();
	});
});
