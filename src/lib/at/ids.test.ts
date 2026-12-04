import { describe, expect, it } from 'vitest';
import { create } from '@atcute/tid';
import {
	formatAtUri,
	isDid,
	isHandle,
	isRkey,
	newTid,
	NSID_GALLERY,
	NSID_PAGE,
	NSID_TILE,
	parseAtUri
} from './ids';

describe('ids', () => {
	it('names the three collections', () => {
		expect(NSID_GALLERY).toBe('host.renderg.tessera.gallery');
		expect(NSID_PAGE).toBe('host.renderg.tessera.page');
		expect(NSID_TILE).toBe('ing.dasl.masl');
	});

	it('parses an at:// URI with a handle authority', () => {
		expect(parseAtUri('at://alice.test/ing.dasl.masl/3mcj')).toEqual({
			did: 'alice.test',
			collection: 'ing.dasl.masl',
			rkey: '3mcj'
		});
	});

	it('parses an at:// URI with a DID authority and round-trips', () => {
		const uri = 'at://did:plc:abc123/ing.dasl.masl/3mcjwwoqjqs2v';
		const parts = parseAtUri(uri);
		expect(parts).toEqual({ did: 'did:plc:abc123', collection: 'ing.dasl.masl', rkey: '3mcjwwoqjqs2v' });
		expect(formatAtUri(parts!)).toBe(uri);
	});

	it('rejects URIs that are not authority/collection/rkey', () => {
		expect(parseAtUri('at://x/y')).toBeNull();
		expect(parseAtUri('at://alice.test/ing.dasl.masl/3mcj/extra')).toBeNull();
		expect(parseAtUri('https://alice.test/ing.dasl.masl/3mcj')).toBeNull();
		expect(parseAtUri('at://alice.test/not_an_nsid/3mcj')).toBeNull();
		expect(parseAtUri('at://not a handle/ing.dasl.masl/3mcj')).toBeNull();
		expect(parseAtUri('')).toBeNull();
	});

	it('validates record keys', () => {
		expect(isRkey('3mcjwwoqjqs2v')).toBe(true);
		expect(isRkey('self')).toBe(true);
		expect(isRkey('a/b')).toBe(false);
		expect(isRkey('..')).toBe(false);
	});

	it('validates DIDs and handles', () => {
		expect(isDid('did:plc:abc123')).toBe(true);
		expect(isDid('alice.test')).toBe(false);
		expect(isHandle('alice.test')).toBe(true);
		expect(isHandle('did:plc:abc')).toBe(false);
	});

	it('makes 13-character TIDs that sort after older ones', () => {
		const older = create((Date.now() - 60_000) * 1000, 0);
		const tid = newTid();
		expect(tid).toHaveLength(13);
		expect(tid > older).toBe(true);
	});
});
