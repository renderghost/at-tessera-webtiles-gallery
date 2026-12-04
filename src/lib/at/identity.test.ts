import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearIdentityCache, IdentityError, resolveActor } from './identity';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';

function didDoc(handle: string | null) {
	return {
		'@context': ['https://www.w3.org/ns/did/v1'],
		id: DID,
		alsoKnownAs: handle ? [`at://${handle}`] : [],
		verificationMethod: [],
		service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.test' }]
	};
}

function json(body: unknown, status = 200, type = 'application/json') {
	return new Response(JSON.stringify(body), { status, headers: { 'content-type': type } });
}

function mockNetwork(opts: { txt?: string | null; doc?: unknown; plcStatus?: number; dohFails?: boolean }) {
	return vi.fn(async (input: RequestInfo | URL) => {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		if (url.pathname.endsWith('/dns-query')) {
			if (opts.dohFails) throw new TypeError('network down');
			const name = url.searchParams.get('name')!;
			const head = { TC: false, RD: true, RA: true, AD: false, CD: false, Question: [{ name, type: 16 }] };
			if (opts.txt === null) return json({ Status: 3, ...head }, 200, 'application/dns-json');
			return json(
				{ Status: 0, ...head, Answer: [{ name, type: 16, TTL: 300, data: `"${opts.txt}"` }] },
				200,
				'application/dns-json'
			);
		}
		if (url.pathname === '/.well-known/atproto-did') return new Response('nope', { status: 404 });
		if (url.host === 'plc.directory') {
			if (opts.plcStatus) return new Response('', { status: opts.plcStatus });
			return json(opts.doc, 200, 'application/did+ld+json');
		}
		throw new TypeError(`unexpected ${url}`);
	});
}

describe('resolveActor', () => {
	afterEach(() => clearIdentityCache());

	it('resolves a handle via DoH and PLC to did, handle and pds', async () => {
		const fetchFn = mockNetwork({ txt: `did=${DID}`, doc: didDoc('alice.test') });
		const actor = await resolveActor('alice.test', fetchFn as typeof fetch);
		expect(actor).toEqual({ did: DID, handle: 'alice.test', pds: 'https://pds.test' });
	});

	it('resolves a DID and keeps the verified handle', async () => {
		const fetchFn = mockNetwork({ txt: `did=${DID}`, doc: didDoc('alice.test') });
		const actor = await resolveActor(DID, fetchFn as typeof fetch);
		expect(actor).toEqual({ did: DID, handle: 'alice.test', pds: 'https://pds.test' });
	});

	it('accepts a leading @ and mixed case', async () => {
		const fetchFn = mockNetwork({ txt: `did=${DID}`, doc: didDoc('alice.test') });
		const actor = await resolveActor('@Alice.Test', fetchFn as typeof fetch);
		expect(actor.did).toBe(DID);
	});

	it('gives kind invalid when the DID document does not claim the handle', async () => {
		const fetchFn = mockNetwork({ txt: `did=${DID}`, doc: didDoc(null) });
		await expect(resolveActor('alice.test', fetchFn as typeof fetch)).rejects.toMatchObject({
			name: 'IdentityError',
			kind: 'invalid'
		});
	});

	it('gives kind invalid for a string that is neither handle nor DID', async () => {
		const fetchFn = mockNetwork({});
		const err = await resolveActor('not a handle', fetchFn as typeof fetch).catch((e) => e);
		expect(err).toBeInstanceOf(IdentityError);
		expect(err.kind).toBe('invalid');
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('gives kind not-found when no DID is published for the handle', async () => {
		const fetchFn = mockNetwork({ txt: null });
		await expect(resolveActor('ghost.test', fetchFn as typeof fetch)).rejects.toMatchObject({ kind: 'not-found' });
	});

	it('gives kind not-found when PLC has no document', async () => {
		const fetchFn = mockNetwork({ plcStatus: 404 });
		await expect(resolveActor(DID, fetchFn as typeof fetch)).rejects.toMatchObject({ kind: 'not-found' });
	});

	it('gives kind network when lookups fail to connect', async () => {
		const fetchFn = mockNetwork({ plcStatus: 503 });
		await expect(resolveActor(DID, fetchFn as typeof fetch)).rejects.toMatchObject({ kind: 'network' });
	});

	it('caches results for ten minutes', async () => {
		vi.useFakeTimers();
		try {
			const fetchFn = mockNetwork({ txt: `did=${DID}`, doc: didDoc('alice.test') });
			await resolveActor('alice.test', fetchFn as typeof fetch);
			const calls = fetchFn.mock.calls.length;
			await resolveActor('alice.test', fetchFn as typeof fetch);
			expect(fetchFn.mock.calls.length).toBe(calls);
			vi.advanceTimersByTime(10 * 60_000 + 1);
			await resolveActor('alice.test', fetchFn as typeof fetch);
			expect(fetchFn.mock.calls.length).toBeGreaterThan(calls);
		} finally {
			vi.useRealTimers();
		}
	});
});
