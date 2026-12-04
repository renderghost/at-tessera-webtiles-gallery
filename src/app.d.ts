// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface PageState {
			/** Set when the gallery opened the directory, so closing it goes back rather than forward. */
			fromGallery?: boolean;
		}
	}
}

interface ImportMetaEnv {
	readonly PUBLIC_SITE_URL?: string;
	readonly PUBLIC_LOAD_DOMAIN?: string;
	readonly PUBLIC_APPMOSPHERE_URL?: string;
	readonly PUBLIC_RELAY_URL?: string;
	readonly PUBLIC_PLC_URL?: string;
	readonly PUBLIC_DOH_URL?: string;
	readonly PUBLIC_E2E?: string;
	readonly PUBLIC_OAUTH_CLIENT_ID?: string;
	readonly PUBLIC_OAUTH_REDIRECT_URI?: string;
}

export {};
