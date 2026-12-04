import { describe, expect, it } from 'vitest';
import { parseTileLink } from './links';

describe('parseTileLink', () => {
	it.each([
		['at://alice.test/ing.dasl.masl/3mcjwwoqjqs2v', 'alice.test'],
		['at://did:plc:abcdefghijklmnopqrstuvwx/ing.dasl.masl/3mcjwwoqjqs2v', 'did:plc:abcdefghijklmnopqrstuvwx'],
		['https://appmosphe.re/@alice.test/3mcjwwoqjqs2v', 'alice.test'],
		['https://appmosphe.re/@alice.test/3mcjwwoqjqs2v/', 'alice.test'],
		['https://appmosphe.re/@alice.test/3mcjwwoqjqs2v?ref=share#top', 'alice.test'],
		['@alice.test/3mcjwwoqjqs2v', 'alice.test'],
		['   @alice.test/3mcjwwoqjqs2v  \n', 'alice.test']
	])('accepts %s', (input, actor) => {
		expect(parseTileLink(input)).toEqual({ actor, rkey: '3mcjwwoqjqs2v' });
	});

	it('reports each kind of failure', () => {
		expect(parseTileLink('')).toEqual({ error: 'empty' });
		expect(parseTileLink('   ')).toEqual({ error: 'empty' });
		expect(parseTileLink('hello')).toEqual({ error: 'unrecognised' });
		expect(parseTileLink('https://example.com/tile.tile')).toEqual({ error: 'unrecognised' });
		expect(parseTileLink('https://appmosphe.re/about')).toEqual({ error: 'unrecognised' });
		expect(parseTileLink('at://x/app.bsky.feed.post/abc')).toEqual({ error: 'wrong-collection' });
		expect(parseTileLink('at://alice.test/ing.dasl.masl/a b')).toEqual({ error: 'bad-rkey' });
		expect(parseTileLink('@alice.test/..')).toEqual({ error: 'bad-rkey' });
		expect(parseTileLink('at://not a handle/ing.dasl.masl/abc')).toEqual({ error: 'unrecognised' });
	});
});
