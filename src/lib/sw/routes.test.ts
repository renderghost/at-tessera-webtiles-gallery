import { describe, expect, it } from 'vitest';
import { strategyFor, type RouteRequest } from './routes';

const ORIGIN = 'https://tessera.renderg.host';
const ASSETS = ['/_app/immutable/entry/start.js', '/favicon.svg'];
const get = (url: string, extra: Partial<RouteRequest> = {}): RouteRequest => ({ method: 'GET', mode: 'cors', destination: '', url, ...extra });

describe('strategyFor', () => {
	it('answers navigations to the app with the page, and its own files from the shell', () => {
		expect(strategyFor(get(`${ORIGIN}/@alice.test`, { mode: 'navigate', destination: 'document' }), ORIGIN, ASSETS)).toBe('page');
		expect(strategyFor(get(`${ORIGIN}/favicon.svg`), ORIGIN, ASSETS)).toBe('shell');
	});

	it('leaves everything that changes or belongs to someone else alone', () => {
		expect(strategyFor(get(`${ORIGIN}/favicon.svg`, { method: 'POST' }), ORIGIN, ASSETS)).toBeNull();
		expect(strategyFor(get('https://pds.example/xrpc/com.atproto.repo.getRecord?repo=x'), ORIGIN, ASSETS)).toBeNull();
		expect(strategyFor(get('https://elsewhere.example/', { mode: 'navigate' }), ORIGIN, ASSETS)).toBeNull();
	});

	it('the directory is asked first, its last answer kept for when it can’t be reached', () => {
		// The catalogue already shows its own copy at once: a cached answer here would keep it a session behind.
		expect(strategyFor(get('https://appmosphe.re/api/feed?sort=new'), ORIGIN, ASSETS)).toBe('network-first');
		expect(strategyFor(get('https://appmosphe.re/api/tiles/alice.test/3abc'), ORIGIN, ASSETS)).toBe('network-first');
	});

	it('pictures are left to the browser’s own cache', () => {
		// Their hosts send no CORS headers, so the worker would see only opaque answers: it couldn't tell a
		// picture from a failure, and would keep either. Both hosts allow caching for a week; failures aren't kept.
		const img = { destination: 'image', mode: 'no-cors' };
		expect(strategyFor(get('https://appmosphe.re/img/did:plc:x/bafkrei', img), ORIGIN, ASSETS)).toBeNull();
		expect(strategyFor(get('https://cdn.bsky.app/img/avatar/plain/did:plc:x/bafkrei@jpeg', img), ORIGIN, ASSETS)).toBeNull();
		expect(strategyFor(get('https://pds.example/xrpc/com.atproto.sync.getBlob?did=x&cid=y', img), ORIGIN, ASSETS)).toBeNull();
	});
});
