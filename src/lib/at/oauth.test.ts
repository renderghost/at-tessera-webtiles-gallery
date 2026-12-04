import { describe, expect, it } from 'vitest';
import { clientMetadata, loopbackClient } from './oauth';
import { config } from '../config';

describe('oauth client metadata', () => {
	it('clientMetadata uses site URL for client_id and redirect', () => {
		const meta = clientMetadata('https://tessera.renderg.host', config.oauthScope);
		expect(meta).toMatchObject({
			client_id: 'https://tessera.renderg.host/oauth-client-metadata.json',
			client_name: 'Tessera',
			client_uri: 'https://tessera.renderg.host',
			redirect_uris: ['https://tessera.renderg.host/oauth/callback'],
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none',
			application_type: 'web',
			dpop_bound_access_tokens: true
		});
	});

	it('scope includes granular repo scopes', () => {
		const meta = clientMetadata('https://tessera.renderg.host/', config.oauthScope);
		const scopes = meta.scope.split(' ');
		expect(scopes).toContain('atproto');
		expect(scopes).toContain('repo:host.renderg.tessera.gallery');
		expect(scopes).toContain('repo:host.renderg.tessera.page');
		expect(scopes).toContain('repo:ing.dasl.masl');
		expect(scopes).toContain('blob:*/*');
		expect(scopes).not.toContain('transition:generic');
		expect(meta.client_id).toBe('https://tessera.renderg.host/oauth-client-metadata.json');
	});

	it('loopbackClient builds the localhost development client id', () => {
		const { clientId, redirectUri } = loopbackClient('http://127.0.0.1:5173', 'atproto repo:a.b.c');
		expect(redirectUri).toBe('http://127.0.0.1:5173/oauth/callback');
		const url = new URL(clientId);
		expect(url.origin).toBe('http://localhost');
		expect(url.searchParams.get('redirect_uri')).toBe(redirectUri);
		expect(url.searchParams.get('scope')).toBe('atproto repo:a.b.c');
	});
});
