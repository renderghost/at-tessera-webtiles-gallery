/**
 * Which of the service worker's ways of answering a request applies (§10). Pure, so it can be tested
 * without a worker.
 *
 * Pictures aren't the worker's: their hosts (appmosphe.re, cdn.bsky.app, PDSes) send no CORS headers,
 * so it would only ever see opaque answers, unable to tell a picture from a failure. The browser's
 * own cache keeps them (both image hosts allow a week) and doesn't keep failures.
 */
export type Strategy = 'page' | 'shell' | 'network-first';

export interface RouteRequest {
	method: string;
	mode: string;
	destination: string;
	url: string;
}

/** How to answer `request`, or null to leave it to the network (and the browser's own cache). */
export function strategyFor(request: RouteRequest, origin: string, assets: readonly string[]): Strategy | null {
	if (request.method !== 'GET') return null;
	const url = new URL(request.url);
	if (request.mode === 'navigate' && url.origin === origin) return 'page';
	if (url.origin === origin && assets.includes(url.pathname)) return 'shell';
	// The catalogue shows its own copy at once and asks for news: the news must be news.
	if (url.hostname === 'appmosphe.re' && url.pathname.startsWith('/api/')) return 'network-first';
	return null;
}
