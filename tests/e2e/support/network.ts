/**
 * A mock AT Protocol network for end-to-end tests, served through Playwright routing:
 * DNS-over-HTTPS, plc.directory, an in-memory PDS at https://pds.test, the relay and appmosphe.re.
 * Any other https request is aborted so a test can never reach the real network.
 */
import type { Page, Route } from '@playwright/test';
import { CODEC_RAW, create, toString } from '@atcute/cid';

export interface MockActor {
	did: string;
	handle: string;
}

export const ALICE: MockActor = { did: 'did:plc:aliceaaaaaaaaaaaaaaaaaaa', handle: 'alice.test' };
export const BOB: MockActor = { did: 'did:plc:bobbbbbbbbbbbbbbbbbbbbbb', handle: 'bob.test' };

export const PDS = 'https://pds.test';
export const RELAY = 'https://relay1.us-east.bsky.network';

type Stored = { cid: string; value: unknown };

function json(route: Route, body: unknown, status = 200, contentType = 'application/json') {
	return route.fulfill({ status, contentType, body: JSON.stringify(body) });
}

function xrpcError(route: Route, status: number, error: string, message = error) {
	return json(route, { error, message }, status);
}

export class MockAtNetwork {
	readonly actors: MockActor[];
	/** did → collection → rkey → record */
	readonly repos = new Map<string, Map<string, Map<string, Stored>>>();
	readonly blobs = new Map<string, Uint8Array>();
	/** Every XRPC call made to the PDS, for assertions. */
	readonly calls: { method: string; body?: unknown; params: URLSearchParams }[] = [];
	appmosphere: (url: URL) => { status: number; body: unknown } | undefined = () => undefined;
	/** Accounts the public AppView's typeahead knows, and the questions it was asked. */
	typeahead: { did: string; handle: string; displayName?: string; avatar?: string }[] = [
		{ did: ALICE.did, handle: ALICE.handle, displayName: 'Alice' },
		{ did: BOB.did, handle: BOB.handle, displayName: 'Bob' }
	];
	readonly typeaheadQueries: string[] = [];
	/** Refuses a PDS method (e.g. a 401 for an ended session) instead of answering it. */
	refuse: (method: string) => { status: number; error: string } | undefined = () => undefined;
	#counter = 0;

	constructor(
		private page: Page,
		actors: MockActor[] = [ALICE, BOB]
	) {
		this.actors = actors;
		for (const a of actors) this.repos.set(a.did, new Map());
	}

	nextCid(prefix = 'bafyrei'): string {
		this.#counter += 1;
		return `${prefix}${'mock'.padEnd(48, 'a')}${this.#counter.toString(36).padStart(6, '0')}`;
	}

	collection(did: string, nsid: string): Map<string, Stored> {
		const repo = this.repos.get(did) ?? new Map();
		this.repos.set(did, repo);
		const coll = repo.get(nsid) ?? new Map<string, Stored>();
		repo.set(nsid, coll);
		return coll;
	}

	/** Seeds a record directly, as if it had been written earlier. */
	seed(did: string, nsid: string, rkey: string, value: unknown): string {
		const cid = this.nextCid();
		this.collection(did, nsid).set(rkey, { cid, value });
		return cid;
	}

	/** Stores blob bytes under their real raw CID (the tile loader checks it) and returns the blob ref. */
	async seedBlob(bytes: Uint8Array, mimeType = 'application/octet-stream') {
		const cid = toString(await create(CODEC_RAW, bytes));
		this.blobs.set(cid, bytes);
		return { $type: 'blob' as const, ref: { $link: cid }, mimeType, size: bytes.length };
	}

	record(did: string, nsid: string, rkey: string): Stored | undefined {
		return this.repos.get(did)?.get(nsid)?.get(rkey);
	}

	async install(): Promise<this> {
		// On the context, so the app's service worker is answered too (Chromium routes a worker's
		// own fetches there, not through the page's routes). A test's page routes still come first.
		const ctx = this.page.context();
		// Registered first, so it has the lowest precedence: everything unmatched is refused.
		await ctx.route(/^https:\/\//, (route) => route.abort('blockedbyclient'));
		await ctx.route('https://cloudflare-dns.com/dns-query**', (route) => this.#doh(route));
		await ctx.route('**/.well-known/atproto-did', (route) => route.fulfill({ status: 404, body: '' }));
		await ctx.route('https://plc.directory/**', (route) => this.#plc(route));
		await ctx.route(`${PDS}/xrpc/**`, (route) => this.#pds(route));
		await ctx.route(`${RELAY}/xrpc/com.atproto.sync.listReposByCollection**`, (route) => {
			const nsid = new URL(route.request().url()).searchParams.get('collection') ?? '';
			const repos = [...this.repos.entries()].filter(([, colls]) => (colls.get(nsid)?.size ?? 0) > 0).map(([did]) => ({ did }));
			return json(route, { repos });
		});
		await ctx.route('https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead**', (route) => {
			const q = new URL(route.request().url()).searchParams.get('q') ?? '';
			this.typeaheadQueries.push(q);
			const actors = this.typeahead.filter((a) => a.handle.startsWith(q) || a.displayName?.toLowerCase().startsWith(q));
			return json(route, { actors });
		});
		await ctx.route('https://appmosphe.re/**', (route) => {
			const answer = this.appmosphere(new URL(route.request().url()));
			return answer ? json(route, answer.body, answer.status) : json(route, { error: 'NotFound' }, 404);
		});
		return this;
	}

	#doh(route: Route) {
		const url = new URL(route.request().url());
		const name = url.searchParams.get('name') ?? '';
		const handle = name.replace(/^_atproto\./, '');
		const actor = this.actors.find((a) => a.handle === handle);
		const head = { TC: false, RD: true, RA: true, AD: false, CD: false, Question: [{ name, type: 16 }] };
		if (!actor) return json(route, { Status: 3, ...head }, 200, 'application/dns-json');
		return json(
			route,
			{ Status: 0, ...head, Answer: [{ name, type: 16, TTL: 300, data: `"did=${actor.did}"` }] },
			200,
			'application/dns-json'
		);
	}

	#plc(route: Route) {
		const did = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
		const actor = this.actors.find((a) => a.did === did);
		if (!actor) return route.fulfill({ status: 404, body: '' });
		return json(
			route,
			{
				'@context': ['https://www.w3.org/ns/did/v1'],
				id: actor.did,
				alsoKnownAs: [`at://${actor.handle}`],
				verificationMethod: [],
				service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }]
			},
			200,
			'application/did+ld+json'
		);
	}

	async #pds(route: Route) {
		const req = route.request();
		const url = new URL(req.url());
		const method = url.pathname.replace('/xrpc/', '');
		const params = url.searchParams;
		let body: unknown;
		if (req.method() === 'POST') {
			const type = req.headers()['content-type'] ?? '';
			body = type.includes('json') ? req.postDataJSON() : req.postDataBuffer();
		}
		this.calls.push({ method, body, params });
		const refused = this.refuse(method);
		if (refused) return xrpcError(route, refused.status, refused.error, 'Refused by the test');

		const uri = (did: string, c: string, r: string) => `at://${did}/${c}/${r}`;

		switch (method) {
			case 'com.atproto.repo.getRecord': {
				const repo = params.get('repo')!;
				const rec = this.record(repo, params.get('collection')!, params.get('rkey')!);
				if (!rec) return xrpcError(route, 400, 'RecordNotFound', 'Could not locate record');
				return json(route, { uri: uri(repo, params.get('collection')!, params.get('rkey')!), ...rec });
			}
			case 'com.atproto.repo.listRecords': {
				const repo = params.get('repo')!;
				const coll = params.get('collection')!;
				const entries = [...(this.repos.get(repo)?.get(coll)?.entries() ?? [])];
				entries.sort(([a], [b]) => (a < b ? 1 : -1));
				return json(route, {
					records: entries.map(([rkey, rec]) => ({ uri: uri(repo, coll, rkey), ...rec }))
				});
			}
			case 'com.atproto.repo.describeRepo': {
				const actor = this.actors.find((a) => a.did === params.get('repo'));
				return json(route, { did: actor?.did, handle: actor?.handle, collections: [] });
			}
			case 'com.atproto.repo.putRecord': {
				const b = body as { repo: string; collection: string; rkey: string; record: unknown; swapRecord?: string | null };
				const coll = this.collection(b.repo, b.collection);
				const current = coll.get(b.rkey);
				if (b.swapRecord !== undefined && (b.swapRecord ?? undefined) !== current?.cid) {
					return xrpcError(route, 400, 'InvalidSwap', `Record was at ${current?.cid ?? 'null'}`);
				}
				const cid = this.nextCid();
				coll.set(b.rkey, { cid, value: b.record });
				return json(route, { uri: uri(b.repo, b.collection, b.rkey), cid });
			}
			case 'com.atproto.repo.applyWrites': {
				const b = body as {
					repo: string;
					writes: { $type: string; collection: string; rkey: string; value?: unknown }[];
				};
				for (const w of b.writes) {
					const coll = this.collection(b.repo, w.collection);
					if (w.$type.endsWith('#delete')) coll.delete(w.rkey);
					else coll.set(w.rkey, { cid: this.nextCid(), value: w.value });
				}
				return json(route, { results: [] });
			}
			case 'com.atproto.repo.uploadBlob': {
				const bytes = new Uint8Array(body as Buffer);
				const mimeType = req.headers()['content-type'] ?? 'application/octet-stream';
				return json(route, { blob: await this.seedBlob(bytes, mimeType) });
			}
			case 'com.atproto.sync.getBlob': {
				const bytes = this.blobs.get(params.get('cid')!);
				if (!bytes) return xrpcError(route, 400, 'BlobNotFound');
				return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from(bytes) });
			}
			default:
				return xrpcError(route, 501, 'MethodNotImplemented', method);
		}
	}
}
