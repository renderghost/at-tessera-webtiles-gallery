import { describe, expect, it } from 'vitest';
import { config } from './config';

describe('config', () => {
	it('defaults point at production hosts', () => {
		expect(config.loadDomain).toBe('load.webtil.es');
		expect(config.siteUrl).toBe('https://tessera.renderg.host');
		expect(config.appmosphereUrl).toBe('https://appmosphe.re');
		expect(config.relayUrl).toBe('https://relay1.us-east.bsky.network');
		expect(config.plcUrl).toBe('https://plc.directory');
		expect(config.dohUrl).toBe('https://cloudflare-dns.com/dns-query');
		expect(config.typeaheadUrl).toBe('https://public.api.bsky.app');
		expect(config.e2e).toBe(false);
	});

	it('requests exactly the granular OAuth scopes Tessera needs', () => {
		expect(config.oauthScope).toBe(
			'atproto repo:host.renderg.tessera.gallery repo:host.renderg.tessera.page repo:ing.dasl.masl blob:*/*'
		);
	});
});
