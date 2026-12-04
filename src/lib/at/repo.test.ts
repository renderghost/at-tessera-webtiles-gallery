import { describe, expect, it, vi } from 'vitest';
import { authedRepo, publicRepo, RepoError } from './repo';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

type Call = { url: URL; init: RequestInit; body?: unknown };

/** A fetch handler (pathname, init) that records calls and answers from `respond`. */
function fakeHandler(respond: (call: Call) => Response | Promise<Response>) {
	const calls: Call[] = [];
	const handler = vi.fn(async (pathname: string, init: RequestInit) => {
		const url = new URL(pathname, 'https://pds.test');
		let body: unknown;
		if (typeof init.body === 'string') body = JSON.parse(init.body);
		else if (init.body) body = init.body;
		const call = { url, init, body };
		calls.push(call);
		return respond(call);
	});
	return { handler, calls };
}

describe('repo', () => {
	it('listAll follows cursors until none is returned', async () => {
		const pages: Record<string, unknown> = {
			'': { cursor: 'c1', records: [{ uri: 'at://x/c/1', cid: 'a', value: { n: 1 } }] },
			c1: { cursor: 'c2', records: [{ uri: 'at://x/c/2', cid: 'b', value: { n: 2 } }] },
			c2: { records: [{ uri: 'at://x/c/3', cid: 'c', value: { n: 3 } }] }
		};
		const { handler, calls } = fakeHandler(({ url }) => json(pages[url.searchParams.get('cursor') ?? '']));
		const repo = authedRepo(DID, handler);
		const all = await repo.listAll<{ n: number }>('host.renderg.tessera.page');
		expect(all.map((r) => r.value.n)).toEqual([1, 2, 3]);
		expect(calls).toHaveLength(3);
		expect(calls[0].url.pathname).toBe('/xrpc/com.atproto.repo.listRecords');
		expect(calls[0].url.searchParams.get('limit')).toBe('100');
		expect(calls[0].url.searchParams.get('repo')).toBe(DID);
	});

	it('listAll stops after 20 pages, however many cursors a PDS hands out', async () => {
		let n = 0;
		const { handler, calls } = fakeHandler(() => json({ cursor: `c${++n}`, records: [{ uri: `at://x/c/${n}`, cid: 'a', value: {} }] }));
		const all = await authedRepo(DID, handler).listAll('host.renderg.tessera.page');
		expect(calls).toHaveLength(20);
		expect(all).toHaveLength(20);
	});

	it('getRecord returns null on RecordNotFound', async () => {
		const { handler } = fakeHandler(() => json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400));
		const repo = authedRepo(DID, handler);
		await expect(repo.getRecord('host.renderg.tessera.gallery', 'self')).resolves.toBeNull();
	});

	it('getRecord returns the record', async () => {
		const { handler } = fakeHandler(() => json({ uri: 'at://x/c/self', cid: 'bafy', value: { a: 1 } }));
		const repo = authedRepo(DID, handler);
		await expect(repo.getRecord('c', 'self')).resolves.toEqual({ uri: 'at://x/c/self', cid: 'bafy', value: { a: 1 } });
	});

	it('putRecord sends swapRecord and maps InvalidSwap to conflict', async () => {
		const { handler, calls } = fakeHandler(() => json({ error: 'InvalidSwap', message: 'Record was at bafyNEW' }, 400));
		const repo = authedRepo(DID, handler);
		const err = await repo.putRecord('host.renderg.tessera.gallery', 'self', { a: 1 }, 'bafyOLD').catch((e) => e);
		expect(err).toBeInstanceOf(RepoError);
		expect(err.kind).toBe('conflict');
		expect(err.status).toBe(400);
		expect(calls[0].body).toMatchObject({
			repo: DID,
			collection: 'host.renderg.tessera.gallery',
			rkey: 'self',
			record: { a: 1 },
			swapRecord: 'bafyOLD'
		});
	});

	it('putRecord with swapRecord null asserts the record does not exist yet', async () => {
		const { handler, calls } = fakeHandler(() => json({ uri: 'at://x/c/self', cid: 'bafyNEW' }));
		const repo = authedRepo(DID, handler);
		await expect(repo.putRecord('c', 'self', { a: 1 }, null)).resolves.toEqual({ uri: 'at://x/c/self', cid: 'bafyNEW' });
		expect(calls[0].body).toHaveProperty('swapRecord', null);
	});

	it('putRecord without swapRecord omits it', async () => {
		const { handler, calls } = fakeHandler(() => json({ uri: 'at://x/c/self', cid: 'bafyNEW' }));
		await authedRepo(DID, handler).putRecord('c', 'self', { a: 1 });
		expect(calls[0].body).not.toHaveProperty('swapRecord');
	});

	it('applyWrites maps actions to the applyWrites union types', async () => {
		const { handler, calls } = fakeHandler(() => json({ results: [] }));
		await authedRepo(DID, handler).applyWrites([
			{ action: 'create', collection: 'p', rkey: '1', value: { a: 1 } },
			{ action: 'update', collection: 'p', rkey: '2', value: { a: 2 } },
			{ action: 'delete', collection: 'p', rkey: '3' }
		]);
		expect(calls[0].url.pathname).toBe('/xrpc/com.atproto.repo.applyWrites');
		expect(calls[0].body).toEqual({
			repo: DID,
			writes: [
				{ $type: 'com.atproto.repo.applyWrites#create', collection: 'p', rkey: '1', value: { a: 1 } },
				{ $type: 'com.atproto.repo.applyWrites#update', collection: 'p', rkey: '2', value: { a: 2 } },
				{ $type: 'com.atproto.repo.applyWrites#delete', collection: 'p', rkey: '3' }
			]
		});
	});

	it('uploadBlob posts octet-stream bytes and returns the blob object', async () => {
		const blob = { $type: 'blob', ref: { $link: 'bafkrei' }, mimeType: 'application/octet-stream', size: 3 };
		const { handler, calls } = fakeHandler(() => json({ blob }));
		const out = await authedRepo(DID, handler).uploadBlob(new Uint8Array([1, 2, 3]));
		expect(out).toEqual(blob);
		expect(calls[0].url.pathname).toBe('/xrpc/com.atproto.repo.uploadBlob');
		expect(new Headers(calls[0].init.headers).get('content-type')).toBe('application/octet-stream');
	});

	it('maps a failed fetch to network', async () => {
		const { handler } = fakeHandler(() => {
			throw new TypeError('Failed to fetch');
		});
		await expect(authedRepo(DID, handler).listAll('c')).rejects.toMatchObject({ name: 'RepoError', kind: 'network' });
	});

	it('maps 401, expired tokens and 429', async () => {
		const cases: [Response, string][] = [
			[json({ error: 'AuthRequired', message: 'no' }, 401), 'auth'],
			[json({ error: 'ExpiredToken', message: 'old' }, 400), 'auth'],
			[json({ error: 'InvalidToken', message: 'bad' }, 400), 'auth'],
			[json({ error: 'RateLimitExceeded', message: 'slow down' }, 429), 'rate-limited'],
			[json({ error: 'InvalidRequest', message: 'bad input' }, 400), 'invalid'],
			[json({ error: 'InternalServerError', message: 'boom' }, 500), 'unknown']
		];
		for (const [res, kind] of cases) {
			const { handler } = fakeHandler(() => res);
			await expect(authedRepo(DID, handler).putRecord('c', 'r', {})).rejects.toMatchObject({ kind });
		}
	});

	it('publicRepo reads from the actor PDS with plain fetch', async () => {
		const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
			const url = new URL(input instanceof Request ? input.url : input.toString());
			expect(url.origin).toBe('https://pds.example');
			return json({ uri: 'at://x/c/self', cid: 'bafy', value: { ok: true } });
		});
		const repo = publicRepo({ did: DID, pds: 'https://pds.example' }, fetchFn as typeof fetch);
		expect(repo.did).toBe(DID);
		await expect(repo.getRecord('c', 'self')).resolves.toMatchObject({ value: { ok: true } });
		expect(fetchFn).toHaveBeenCalledOnce();
	});
});
