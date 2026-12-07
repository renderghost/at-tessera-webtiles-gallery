/**
 * Real, runnable test tiles published into the mock PDS, and galleries that use them.
 * Each tile is one HTML resource stored as a blob under its true CID, so the tile
 * loader fetches, verifies and runs it exactly as it would a published tile.
 */
import type { Frame, Page } from '@playwright/test';
import type { MaslSizing } from '@dasl/tile-lexicon';
import type { MockActor, MockAtNetwork } from './network';

export interface FixtureTile {
	rkey: string;
	name: string;
	html: string;
	sizing?: MaslSizing;
	backgroundColor?: string;
}

const doc = (title: string, body: string, script = '') =>
	`<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>` +
	`<style>html,body{height:100%;margin:0}body{display:grid;place-items:center;font:28px system-ui;background:#f4efe6;color:#222}</style>` +
	`<body>${body}${script ? `<script>${script}</script>` : ''}</body></html>`;

export const COUNTER: FixtureTile = {
	rkey: '3counter00001',
	name: 'Counter',
	html: doc(
		'Counter',
		'<main><output id="count">0</output> <button id="inc" type="button">Add one</button></main>',
		"let n=0;const o=document.getElementById('count');document.getElementById('inc').addEventListener('click',()=>{o.textContent=String(++n)});"
	)
};

export const WIDE: FixtureTile = {
	rkey: '3widebanner01',
	name: 'Wide Banner',
	html: doc('Wide Banner', '<h1 id="banner">A very wide banner</h1>'),
	sizing: { width: 1600, height: 400 }
};

/** A tile designed small, with its own colour: fills the card, or shows at its own size on that colour. */
export const SMALL: FixtureTile = {
	rkey: '3smallfixed01',
	name: 'Small Fixed',
	html: doc('Small Fixed', '<p id="small">Six by four</p>'),
	sizing: { width: 560, height: 400 },
	backgroundColor: '#1d1a16'
};

/** A tile designed tiny: at its own size it leaves fill all round it, even on a phone. */
export const TINY: FixtureTile = {
	rkey: '3tinyfixed001',
	name: 'Tiny Fixed',
	html: doc('Tiny Fixed', '<p id="tiny">Tiny</p>'),
	sizing: { width: 240, height: 180 },
	backgroundColor: '#2a4d3e'
};

/** A tile designed tall: fills the card, or shows at its own size, the card scrolling. */
export const TALL: FixtureTile = {
	rkey: '3tallfixed001',
	name: 'Tall Fixed',
	html: doc('Tall Fixed', '<main style="display:grid;align-content:space-between;height:100%"><p id="top">Top</p><p id="bottom">Bottom</p></main>'),
	sizing: { width: 400, height: 1336 },
	backgroundColor: '#20183a'
};

/** A tile that can resize and shows the size it was last granted, for checking what the stage tells it. */
export const GRANTED: FixtureTile = {
	rkey: '3granted00001',
	name: 'Granted',
	html: doc(
		'Granted',
		'<output id="granted">none</output>',
		"import('/.well-known/web-tiles/size.js').then((s)=>{const g=document.getElementById('granted');s.addSizeHandler(({width,height})=>{g.textContent=width+'x'+height});s.listen();});"
	)
};

export const LINKER: FixtureTile = {
	rkey: '3linker000001',
	name: 'Linker',
	html: doc('Linker', '<a id="out" href="https://example.com/page?x=1">Open example</a>')
};

export const PLAIN: FixtureTile = {
	rkey: '3plain0000001',
	name: 'Plain',
	html: doc('Plain', '<p id="plain">Nothing to see</p>')
};

export const tileUri = (actor: MockActor, tile: Pick<FixtureTile, 'rkey'>) => `at://${actor.did}/ing.dasl.masl/${tile.rkey}`;

export async function publishTile(net: MockAtNetwork, actor: MockActor, tile: FixtureTile): Promise<string> {
	const blob = await net.seedBlob(new TextEncoder().encode(tile.html), 'text/html');
	const masl: Record<string, unknown> = {
		name: tile.name,
		resources: { '/': { src: blob, 'content-type': 'text/html' } }
	};
	if (tile.sizing) masl.sizing = tile.sizing;
	if (tile.backgroundColor) masl.background_color = tile.backgroundColor;
	net.seed(actor.did, 'ing.dasl.masl', tile.rkey, {
		$type: 'ing.dasl.masl',
		cid: net.nextCid(),
		tile: masl,
		createdAt: '2026-11-01T00:00:00.000Z'
	});
	return tileUri(actor, tile);
}

export interface Listing {
	actor: MockActor;
	tile: FixtureTile;
	categories?: string[];
	likeCount?: number;
	createdAt?: string;
	description?: string;
	icon?: string;
}

/** appmosphe.re's view of a published tile, as its feed and lookup return it. */
function feedItem(l: Listing) {
	return {
		uri: tileUri(l.actor, l.tile),
		did: l.actor.did,
		rkey: l.tile.rkey,
		handle: l.actor.handle,
		name: l.tile.name,
		description: l.description ?? null,
		categories: l.categories ?? [],
		icon: l.icon ?? null,
		screenshots: [],
		sizing: l.tile.sizing ?? null,
		likeCount: l.likeCount ?? 0,
		createdAt: l.createdAt ?? '2026-11-01T00:00:00.000Z',
		author: { did: l.actor.did, handle: l.actor.handle }
	};
}

/** Serves these tiles as appmosphe.re's feed (one page) and per-tile lookups. */
export function serveDirectory(net: MockAtNetwork, listings: Listing[]): void {
	const items = listings.map(feedItem);
	net.appmosphere = (url) => {
		if (url.pathname === '/api/feed') return { status: 200, body: { tiles: items, cursor: null } };
		const m = /^\/api\/tiles\/([^/]+)\/([^/]+)$/.exec(url.pathname);
		if (m) {
			const [actor, rkey] = [decodeURIComponent(m[1]), decodeURIComponent(m[2])];
			const hit = items.find((t) => t.rkey === rkey && (t.did === actor || t.handle === actor));
			return hit ? { status: 200, body: hit } : { status: 404, body: { error: 'NotFound' } };
		}
		return undefined;
	};
}

export interface SeedPage {
	rkey: string;
	name: string;
	emoji?: string;
	tiles: string[];
	/** Each tile's saved view, by its place on the page. */
	views?: Record<number, string>;
	/** Card widths by tile index (issue #7). */
	widths?: Record<number, string>;
}

/** Writes a gallery with these pages straight into the owner's repo. */
export function seedGallery(net: MockAtNetwork, owner: MockActor, pages: SeedPage[]): void {
	const at = '2026-11-02T00:00:00.000Z';
	for (const p of pages) {
		net.seed(owner.did, 'host.renderg.tessera.page', p.rkey, {
			$type: 'host.renderg.tessera.page',
			name: p.name,
			...(p.emoji ? { emoji: p.emoji } : {}),
			tiles: p.tiles.map((uri, i) => ({
				id: `${p.rkey}-e${i}`,
				uri,
				...(p.views?.[i] ? { view: p.views[i] } : {}),
				...(p.widths?.[i] ? { cardWidth: p.widths[i] } : {}),
				addedAt: at
			})),
			createdAt: at,
			updatedAt: at
		});
	}
	net.seed(owner.did, 'host.renderg.tessera.gallery', 'self', {
		$type: 'host.renderg.tessera.gallery',
		pages: pages.map((p) => `at://${owner.did}/host.renderg.tessera.page/${p.rkey}`),
		createdAt: at,
		updatedAt: at
	});
}

/** The frame (at any depth) whose document holds `selector`: tiles run three frames deep. */
export async function tileFrame(page: Page, selector: string, timeout = 20_000): Promise<Frame> {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		for (const frame of page.frames()) {
			if (frame === page.mainFrame()) continue;
			try {
				if ((await frame.locator(selector).count()) > 0) return frame;
			} catch {
				// a frame navigating away; look again
			}
		}
		await page.waitForTimeout(100);
	}
	throw new Error(`No tile frame with ${selector}`);
}
