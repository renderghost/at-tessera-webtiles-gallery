/**
 * Runtime configuration. Every value has a production default and may be
 * overridden at build time with a PUBLIC_* environment variable.
 */
/** Normalise a host or origin: strip a trailing slash, keep any scheme given. */
function trimSlash(value: string): string {
	return value.replace(/\/+$/, '');
}

export const config = {
	siteUrl: trimSlash(import.meta.env.PUBLIC_SITE_URL || 'https://tessera.renderg.host'),
	/** Host (or origin, in tests) that serves tiles; never this app's own origin. */
	loadDomain: trimSlash(import.meta.env.PUBLIC_LOAD_DOMAIN || 'load.webtil.es'),
	appmosphereUrl: trimSlash(import.meta.env.PUBLIC_APPMOSPHERE_URL || 'https://appmosphe.re'),
	relayUrl: trimSlash(import.meta.env.PUBLIC_RELAY_URL || 'https://relay1.us-east.bsky.network'),
	plcUrl: trimSlash(import.meta.env.PUBLIC_PLC_URL || 'https://plc.directory'),
	dohUrl: import.meta.env.PUBLIC_DOH_URL || 'https://cloudflare-dns.com/dns-query',
	/** Public AppView answering account typeahead on sign-in; no session needed. */
	typeaheadUrl: trimSlash(import.meta.env.PUBLIC_TYPEAHEAD_URL || 'https://public.api.bsky.app'),
	oauthClientId: import.meta.env.PUBLIC_OAUTH_CLIENT_ID || '',
	oauthRedirectUri: import.meta.env.PUBLIC_OAUTH_REDIRECT_URI || '',
	oauthScope:
		'atproto repo:host.renderg.tessera.gallery repo:host.renderg.tessera.page repo:ing.dasl.masl blob:*/*',
	e2e: import.meta.env.PUBLIC_E2E === '1'
} as const;

export type Config = typeof config;
