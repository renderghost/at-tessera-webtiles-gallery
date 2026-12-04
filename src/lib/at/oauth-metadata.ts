/** OAuth client metadata. Pure: shared by the app and the Vite build plugin. */
export interface ClientMetadata {
	client_id: string;
	client_name: string;
	client_uri: string;
	logo_uri: string;
	redirect_uris: string[];
	scope: string;
	grant_types: string[];
	response_types: string[];
	token_endpoint_auth_method: 'none';
	application_type: 'web';
	dpop_bound_access_tokens: true;
}

export const CALLBACK_PATH = '/oauth/callback';
export const METADATA_PATH = '/oauth-client-metadata.json';

const trim = (url: string) => url.replace(/\/+$/, '');

export function clientMetadata(siteUrl: string, scope: string): ClientMetadata {
	const site = trim(siteUrl);
	return {
		client_id: `${site}${METADATA_PATH}`,
		client_name: 'Tessera',
		client_uri: site,
		logo_uri: `${site}/icons/192.png`,
		redirect_uris: [`${site}${CALLBACK_PATH}`],
		scope,
		grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code'],
		token_endpoint_auth_method: 'none',
		application_type: 'web',
		dpop_bound_access_tokens: true
	};
}

/** The loopback client used on http:// origins (development and tests): no hosted metadata needed. */
export function loopbackClient(origin: string, scope: string): { clientId: string; redirectUri: string } {
	const redirectUri = `${trim(origin)}${CALLBACK_PATH}`;
	const clientId =
		`http://localhost?redirect_uri=${encodeURIComponent(redirectUri)}` + `&scope=${encodeURIComponent(scope)}`;
	return { clientId, redirectUri };
}
