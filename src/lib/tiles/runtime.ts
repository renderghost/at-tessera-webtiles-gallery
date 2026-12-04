/**
 * The tile runtime: one mothership for the page, tile loading, and the
 * mapping from every way a tile can fail to what its slot shows.
 */
import { Tile, TileLoadError, TileMothership, type TileErrorEvent } from '@dasl/tile-loader';
import { ATTileLoader } from '@dasl/tile-loader/at';
import { pdsDestination } from '../at/destinations';
import { CARTileLoader } from '@dasl/tile-loader/car';
import { config } from '../config';

export type ErrorReason =
	| 'timeout'
	| 'version'
	| 'worker'
	| 'unsupported'
	| 'frame'
	| 'content'
	| 'stopped'
	| 'missing'
	| 'unreachable'
	| 'offline';
export type SlotAction = 'retry' | 'reload-app' | 'remove' | 'none';

export type SlotState =
	| { kind: 'idle' }
	| { kind: 'loading' }
	| { kind: 'live' }
	| { kind: 'error'; reason: ErrorReason; message: string; action: SlotAction };

const err = (reason: ErrorReason, message: string, action: SlotAction): SlotState => ({
	kind: 'error',
	reason,
	message,
	action
});

const COPY = {
	missing: err('missing', 'This tile is no longer available.', 'remove'),
	unreachable: err('unreachable', 'Couldn’t reach the tile’s server.', 'retry'),
	offline: err('offline', 'Connect to the internet to run tiles.', 'none'),
	timeout: err('timeout', 'The tile is taking too long to start.', 'retry'),
	version: err('version', 'Tessera needs a refresh to run tiles.', 'reload-app'),
	worker: err('worker', 'Your browser is blocking storage this tile needs. Allow cross-site storage to run tiles.', 'none'),
	unsupported: err('unsupported', 'Tiles need Safari 17.4, Chrome 119 or Firefox 121 or newer.', 'none'),
	frame: err('frame', 'The tile didn’t start. Reload to try again.', 'reload-app'),
	content: err('content', 'This tile’s files are unavailable.', 'retry'),
	stopped: err('stopped', 'The tile tried to leave its frame and was stopped.', 'retry'),
	invalid: err('content', 'This isn’t a tile Tessera can run.', 'remove'),
	integrity: err('content', 'This tile’s files don’t match what was published.', 'remove'),
	tooLarge: err('content', 'This tile is too large to run here.', 'remove'),
	changed: err('content', 'This tile changed while it was loading.', 'retry'),
	destination: err('unreachable', 'Tiles from this server can’t be loaded.', 'none'),
	wipe: err('frame', 'The tile couldn’t start cleanly. Try again.', 'retry'),
	unknown: err('content', 'Something went wrong loading this tile.', 'retry')
} as const satisfies Record<string, SlotState>;

let instance: TileMothership | undefined;

export function mothership(): TileMothership {
	if (!instance) {
		instance = new TileMothership({ loadDomain: config.loadDomain });
		instance.addLoader(new ATTileLoader({ plcUrl: config.plcUrl, destinations: { pds: pdsDestination } }));
		instance.init();
	}
	return instance;
}

const records = new Map<string, { uri: string; tile: Promise<Tile> }>();

/**
 * The tile at an at:// URI (with a DID). Cached for the session under `cacheKey` (the URI unless
 * given): each gallery entry passes its own key, so copies on different pages run separately.
 * Failures are not cached, so retry works.
 */
export function loadTileRecord(uri: string, cacheKey: string = uri): Promise<Tile> {
	const cached = records.get(cacheKey);
	if (cached) return cached.tile;
	const tile = mothership()
		.loadTile(uri, {})
		.then((tile) => {
			if (!tile) throw new TileLoadError('record-invalid', `${uri} is not a tile`);
			return tile;
		});
	const entry = { uri, tile };
	tile.catch(() => records.get(cacheKey) === entry && records.delete(cacheKey));
	records.set(cacheKey, entry);
	return tile;
}

/** Drops a cached tile so the next load fetches the author's current record. */
export function forgetTile(cacheKey: string): void {
	records.delete(cacheKey);
}

/** Drops every cached copy of a tile, whatever entry it was loaded for (its author published a new version). */
export function forgetTileUri(uri: string): void {
	for (const [key, entry] of records) if (entry.uri === uri) records.delete(key);
}

/** A tile from a .tile file's bytes (uploads and their preview); every block is checked against its CID. */
export async function loadTileFromBytes(bytes: ArrayBuffer, name: string): Promise<Tile> {
	const loader = new CARTileLoader(['file']);
	const tile = await loader.processContent(bytes, 'file', `file:///${encodeURIComponent(name)}`, mothership(), {});
	if (!tile) throw new TileLoadError('record-invalid', `${name} is not a .tile file`);
	return tile;
}

export function stateForLoadError(error: unknown): SlotState {
	if (!(error instanceof TileLoadError)) return COPY.unknown;
	switch (error.code) {
		case 'not-found':
			return COPY.missing;
		case 'network':
		case 'upstream':
		case 'rate-limited':
			return COPY.unreachable;
		case 'timeout':
			return COPY.timeout;
		case 'record-invalid':
			return COPY.invalid;
		case 'integrity':
			return COPY.integrity;
		case 'too-large':
		case 'over-budget':
			return COPY.tooLarge;
		case 'record-changed':
			return COPY.changed;
		case 'destination':
			return COPY.destination;
		default:
			return COPY.unknown;
	}
}

/** A tile's `error` (start failure or resource failure) or `stopped` event → slot state. */
export function stateForTileError(ev: Event): SlotState {
	if (ev.type === 'stopped') return COPY.stopped;
	const loadError = (ev as Event & { error?: unknown }).error;
	if (loadError instanceof TileLoadError) return stateForLoadError(loadError);
	switch ((ev as TileErrorEvent).reason) {
		case 'timeout':
			return COPY.timeout;
		case 'version':
			return COPY.version;
		case 'worker':
			return COPY.worker;
		case 'unsupported':
			return COPY.unsupported;
		case 'frame':
			return COPY.frame;
		case 'content':
			return COPY.content;
		case 'integrity':
			return COPY.integrity;
		case 'wipe':
			return COPY.wipe;
		default:
			return COPY.unknown;
	}
}

/** The loader's floor: service workers (in frames) and Promise.withResolvers (Safari 17.4, Chrome 119, Firefox 121). */
export function browserSupported(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		'serviceWorker' in navigator &&
		typeof (Promise as { withResolvers?: unknown }).withResolvers === 'function'
	);
}

export const UNSUPPORTED_STATE = COPY.unsupported;
/** No connection (§10): tiles can't start until there is one. */
export const OFFLINE_STATE = COPY.offline;
