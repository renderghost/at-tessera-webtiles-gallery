/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />
/**
 * The offline shell (§10). Tiles never run offline (each needs the loading server); what this keeps
 * is the app itself and the directory's last listing. Pictures already seen are kept by the browser's
 * own cache (see ./lib/sw/routes.ts), and the gallery's records by the gallery store, on this device.
 */
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { strategyFor } from './lib/sw/routes';

const sw = self as unknown as ServiceWorkerGlobalScope;

const SHELL = `tessera-shell-${version}`;
const DIRECTORY = 'tessera-directory';
// Anything else, including the picture cache of earlier versions, is cleared on activate.
const KEEP = new Set([SHELL, DIRECTORY]);
const ASSETS = [...immutable, ...assets].map(({ path }) => `/${path.replace(/^\//, '')}`);
/** Every route is the same single page; it's kept under one name. */
const PAGE = '/index.html';

async function install(): Promise<void> {
	const cache = await caches.open(SHELL);
	// One file that won't come shouldn't cost the rest.
	await Promise.all(ASSETS.map((path) => cache.add(path).catch(() => undefined)));
	const page = await fetch('/', { cache: 'reload' }).catch(() => null);
	if (page?.ok) await cache.put(PAGE, page);
}

sw.addEventListener('install', (event) => {
	event.waitUntil(install().then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

async function shellFirst(request: Request): Promise<Response> {
	// The page asks for its modules with an Origin header, which the precache didn't send: a Vary
	// on Origin mustn't make the copy unusable.
	const cached = await caches.match(request, { cacheName: SHELL, ignoreVary: true });
	return cached ?? fetch(request);
}

async function navigation(request: Request): Promise<Response> {
	try {
		const res = await fetch(request);
		// The freshest copy of the page is the one to fall back on.
		if (res.ok && res.type === 'basic') await (await caches.open(SHELL)).put(PAGE, res.clone());
		return res;
	} catch {
		// Offline: every route is the same single page.
		return (await caches.match(PAGE, { cacheName: SHELL, ignoreVary: true })) ?? Response.error();
	}
}

async function networkFirst(request: Request): Promise<Response> {
	const cache = await caches.open(DIRECTORY);
	try {
		const res = await fetch(request);
		// Only whole, good answers are kept, and keeping one never costs the answer.
		if (res.ok) await cache.put(request, res.clone()).catch(() => undefined);
		return res;
	} catch (err) {
		const cached = await cache.match(request);
		if (cached) return cached;
		throw err;
	}
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	switch (strategyFor(request, sw.location.origin, ASSETS)) {
		case 'page':
			return event.respondWith(navigation(request));
		case 'shell':
			return event.respondWith(shellFirst(request));
		case 'network-first':
			return event.respondWith(networkFirst(request));
	}
});
