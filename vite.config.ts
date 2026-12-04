import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { clientMetadata, loopbackClient, METADATA_PATH } from './src/lib/at/oauth-metadata.ts';

const OAUTH_SCOPE =
	'atproto repo:host.renderg.tessera.gallery repo:host.renderg.tessera.page repo:ing.dasl.masl blob:*/*';
const DEV_ORIGIN = 'http://127.0.0.1:5173';

/**
 * OAuth client identity. On an https site the client is the hosted metadata document,
 * emitted at build; on http (dev, preview, tests) it is the loopback client.
 */
function oauthClient(siteUrl: string): Plugin {
	const https = siteUrl.startsWith('https://');
	return {
		name: 'tessera-oauth-client',
		config(_conf, { command }) {
			if (command === 'build' && https) {
				const meta = clientMetadata(siteUrl, OAUTH_SCOPE);
				process.env.PUBLIC_OAUTH_CLIENT_ID = meta.client_id;
				process.env.PUBLIC_OAUTH_REDIRECT_URI = meta.redirect_uris[0];
			} else {
				const origin = command === 'build' ? siteUrl : DEV_ORIGIN;
				const { clientId, redirectUri } = loopbackClient(origin, OAUTH_SCOPE);
				process.env.PUBLIC_OAUTH_CLIENT_ID = clientId;
				process.env.PUBLIC_OAUTH_REDIRECT_URI = redirectUri;
			}
		},
		generateBundle() {
			if (!https || this.environment?.name !== 'client') return;
			this.emitFile({
				type: 'asset',
				fileName: METADATA_PATH.slice(1),
				source: JSON.stringify(clientMetadata(siteUrl, OAUTH_SCOPE), null, '\t') + '\n'
			});
		}
	};
}

/** Origin of the tile loading server, for the CSP's frame-src. */
function loadOrigin(domain: string | undefined): string {
	const value = domain || 'load.webtil.es';
	return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`).origin;
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'PUBLIC_');
	const frameOrigin = loadOrigin(process.env.PUBLIC_LOAD_DOMAIN ?? env.PUBLIC_LOAD_DOMAIN);
	const siteUrl = (process.env.PUBLIC_SITE_URL ?? env.PUBLIC_SITE_URL ?? 'https://tessera.renderg.host').replace(
		/\/+$/,
		''
	);

	return {
		envPrefix: ['VITE_', 'PUBLIC_'],
		// Fonts stay files: the CSP allows fonts from 'self' only, and inlined data: fonts would be blocked.
		build: { assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
		plugins: [
			oauthClient(siteUrl),
			sveltekit({
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter({ fallback: 'index.html', strict: false }),
				// Registered by the app itself, in production builds only (src/routes/+layout.svelte).
				serviceWorker: { register: false },
				// Spec §13. Delivered as a <meta> tag so SvelteKit can hash its inline bootstrap.
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['self'],
						'script-src': ['self'],
						'style-src': ['self', 'unsafe-inline'],
						'frame-src': [frameOrigin as 'self'],
						'connect-src': ['self', 'https:', 'blob:'],
						'img-src': ['self', 'https:', 'blob:', 'data:'],
						'font-src': ['self'],
						'worker-src': ['self'],
						'manifest-src': ['self'],
						'base-uri': ['self'],
						'form-action': ['self'],
						'object-src': ['none']
					}
				}
			})
		],
		test: {
			environment: 'jsdom',
			include: ['src/**/*.test.ts'],
			restoreMocks: true
		}
	};
});
