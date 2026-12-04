import { describe, expect, it, vi } from 'vitest';

const constructed: unknown[] = [];
vi.mock('@dasl/tile-loader', async (importOriginal) => {
	const real = await importOriginal<typeof import('@dasl/tile-loader')>();
	class FakeMothership {
		conf: unknown;
		loaders: unknown[] = [];
		inited = 0;
		constructor(conf: unknown) {
			this.conf = conf;
			constructed.push(this);
		}
		init() {
			this.inited++;
		}
		addLoader(l: unknown) {
			this.loaders.push(l);
		}
		loadTile = vi.fn(async (url: string) => {
			if (url.endsWith('/gone')) throw new real.TileLoadError('not-found', 'no record');
			if (url.endsWith('/odd')) return false;
			return { url };
		});
	}
	return { ...real, TileMothership: FakeMothership };
});
vi.mock('@dasl/tile-loader/at', () => ({
	ATTileLoader: class {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	},
	publicEndpoint: (e: string) => (e.startsWith('https://') ? e : false)
}));

import { TileLoadError } from '@dasl/tile-loader';
import { config } from '../config';
import { loadTileRecord, mothership, stateForLoadError, stateForTileError } from './runtime';

const tileEvent = (type: string, extra: Record<string, unknown> = {}) => Object.assign(new Event(type), extra);

describe('mothership', () => {
	it('is a configured singleton, initialised once, with the AT loader', () => {
		const a = mothership();
		const b = mothership();
		expect(a).toBe(b);
		expect(constructed).toHaveLength(1);
		const fake = a as unknown as { conf: { loadDomain: string }; inited: number; loaders: unknown[] };
		expect(fake.conf.loadDomain).toBe(config.loadDomain);
		expect(fake.inited).toBe(1);
		expect(fake.loaders).toHaveLength(1);
	});
});

describe('loadTileRecord', () => {
	it('caches by uri for the session', async () => {
		const uri = 'at://did:plc:x/ing.dasl.masl/one';
		const first = await loadTileRecord(uri);
		expect(await loadTileRecord(uri)).toBe(first);
	});

	it('rejects with TileLoadError and does not cache failures', async () => {
		const uri = 'at://did:plc:x/ing.dasl.masl/gone';
		await expect(loadTileRecord(uri)).rejects.toMatchObject({ code: 'not-found' });
		await expect(loadTileRecord(uri)).rejects.toMatchObject({ code: 'not-found' });
		const loadTile = (mothership() as unknown as { loadTile: ReturnType<typeof vi.fn> }).loadTile;
		expect(loadTile.mock.calls.filter(([u]) => u === uri)).toHaveLength(2);
	});

	it('treats an address no loader takes as an invalid record', async () => {
		await expect(loadTileRecord('at://did:plc:x/ing.dasl.masl/odd')).rejects.toMatchObject({ code: 'record-invalid' });
	});
});

describe('stateForLoadError', () => {
	it.each([
		['not-found', 'missing', 'This tile is no longer available.', 'remove'],
		['network', 'unreachable', 'Couldn’t reach the tile’s server.', 'retry'],
		['upstream', 'unreachable', 'Couldn’t reach the tile’s server.', 'retry'],
		['rate-limited', 'unreachable', 'Couldn’t reach the tile’s server.', 'retry'],
		['timeout', 'timeout', 'The tile is taking too long to start.', 'retry']
	] as const)('%s → %s', (code, reason, message, action) => {
		expect(stateForLoadError(new TileLoadError(code, 'x'))).toEqual({ kind: 'error', reason, message, action });
	});

	it('maps the remaining codes to content errors', () => {
		for (const code of ['record-invalid', 'integrity', 'too-large', 'over-budget', 'record-changed'] as const) {
			const state = stateForLoadError(new TileLoadError(code, 'x'));
			expect(state).toMatchObject({ kind: 'error', reason: 'content' });
		}
		expect(stateForLoadError(new TileLoadError('destination', 'x'))).toMatchObject({ reason: 'unreachable', action: 'none' });
		expect(stateForLoadError(new Error('weird'))).toMatchObject({ kind: 'error', reason: 'content', action: 'retry' });
	});
});

describe('stateForTileError', () => {
	it.each([
		['timeout', 'timeout', 'The tile is taking too long to start.', 'retry'],
		['version', 'version', 'Tessera needs a refresh to run tiles.', 'reload-app'],
		['worker', 'worker', 'Your browser is blocking storage this tile needs. Allow cross-site storage to run tiles.', 'none'],
		['unsupported', 'unsupported', 'Tiles need Safari 17.4, Chrome 119 or Firefox 121 or newer.', 'none'],
		['frame', 'frame', 'The tile didn’t start. Reload to try again.', 'reload-app'],
		['content', 'content', 'This tile’s files are unavailable.', 'retry']
	] as const)('error reason %s', (reason, kind, message, action) => {
		expect(stateForTileError(tileEvent('error', { reason }))).toEqual({ kind: 'error', reason: kind, message, action });
	});

	it('maps a stopped tile', () => {
		expect(stateForTileError(tileEvent('stopped', { reason: 'blocked' }))).toEqual({
			kind: 'error',
			reason: 'stopped',
			message: 'The tile tried to leave its frame and was stopped.',
			action: 'retry'
		});
	});

	it('maps a resource failure through its TileLoadError', () => {
		expect(stateForTileError(tileEvent('error', { error: new TileLoadError('network', 'x') }))).toMatchObject({
			reason: 'unreachable',
			action: 'retry'
		});
	});

	it('maps integrity and wipe failures', () => {
		expect(stateForTileError(tileEvent('error', { reason: 'integrity' }))).toMatchObject({ reason: 'content', action: 'remove' });
		expect(stateForTileError(tileEvent('error', { reason: 'wipe' }))).toMatchObject({ reason: 'frame', action: 'retry' });
	});
});
