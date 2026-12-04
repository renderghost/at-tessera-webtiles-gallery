/**
 * Runtime configuration. Every value has a production default and may be
 * overridden at build time with a PUBLIC_* environment variable.
 */
const env = import.meta.env;

/** Normalise a host or origin: strip a trailing slash, keep any scheme given. */
function trimSlash(value: string): string {
	return value.replace(/\/+$/, '');
}

export const config = {
	siteUrl: trimSlash(env.PUBLIC_SITE_URL || 'https://tessera.renderg.host'),
	/** Host (or origin, in tests) that serves tiles; never this app's own origin. */
	loadDomain: trimSlash(env.PUBLIC_LOAD_DOMAIN || 'load.webtil.es'),
	appmosphereUrl: trimSlash(env.PUBLIC_APPMOSPHERE_URL || 'https://appmosphe.re'),
	relayUrl: trimSlash(env.PUBLIC_RELAY_URL || 'https://relay1.us-east.bsky.network'),
	plcUrl: trimSlash(env.PUBLIC_PLC_URL || 'https://plc.directory'),
	dohUrl: env.PUBLIC_DOH_URL || 'https://cloudflare-dns.com/dns-query',
	oauthClientId: env.PUBLIC_OAUTH_CLIENT_ID || '',
	oauthRedirectUri: env.PUBLIC_OAUTH_REDIRECT_URI || '',
	oauthScope:
		'atproto repo:host.renderg.tessera.gallery repo:host.renderg.tessera.page repo:ing.dasl.masl blob:*/*',
	e2e: env.PUBLIC_E2E === '1'
} as const;

export type Config = typeof config;
