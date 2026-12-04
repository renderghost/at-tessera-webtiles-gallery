/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />
/**
 * The offline shell (§10). Tiles never run offline (each needs the loading server); what this keeps
 * is the app itself, the directory's last listing and the pictures already seen. The gallery's own
 * records are kept by the gallery store, on this device.
 */
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';

const sw = self as unknown as ServiceWorkerGlobalScope;

const SHELL = `tessera-shell-${version}`;
const DIRECTORY = 'tessera-directory';
const IMAGES = 'tessera-images';
const IMAGE_LIMIT = 300;
const KEEP = new Set([SHELL, DIRECTORY, IMAGES]);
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

/**
 * A picture the page shows (an <img>, not a fetch): directory screenshots, icons and avatars. A tile's
 * own files also come from getBlob, but by fetch, and they're the tile runtime's to check, not ours.
 */
function isImage(request: Request, url: URL): boolean {
	if (request.destination !== 'image') return false;
	if (url.hostname === 'appmosphe.re' && url.pathname.startsWith('/img/')) return true;
	if (url.hostname === 'cdn.bsky.app' && url.pathname.startsWith('/img/')) return true;
	return url.pathname === '/xrpc/com.atproto.sync.getBlob';
}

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

async function staleWhileRevalidate(event: FetchEvent): Promise<Response> {
	const cache = await caches.open(DIRECTORY);
	const cached = await cache.match(event.request);
	const fresh = fetch(event.request).then(async (res) => {
		// Only whole, good answers are kept.
		if (res.ok) await cache.put(event.request, res.clone());
		return res;
	});
	if (cached) {
		event.waitUntil(fresh.catch(() => undefined));
		return cached;
	}
	return fresh;
}

async function cacheFirst(request: Request): Promise<Response> {
	const cache = await caches.open(IMAGES);
	const cached = await cache.match(request);
	if (cached) return cached;
	const res = await fetch(request);
	if (res.ok || res.type === 'opaque') {
		await cache.put(request, res.clone());
		// Bounded: the oldest go first.
		const keys = await cache.keys();
		await Promise.all(keys.slice(0, Math.max(0, keys.length - IMAGE_LIMIT)).map((k) => cache.delete(k)));
	}
	return res;
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (request.mode === 'navigate' && url.origin === sw.location.origin) return event.respondWith(navigation(request));
	if (url.origin === sw.location.origin && ASSETS.includes(url.pathname)) return event.respondWith(shellFirst(request));
	if (url.hostname === 'appmosphe.re' && url.pathname.startsWith('/api/')) return event.respondWith(staleWhileRevalidate(event));
	if (isImage(request, url)) return event.respondWith(cacheFirst(request));
});
