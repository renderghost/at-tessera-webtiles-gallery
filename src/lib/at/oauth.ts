/** AT Protocol OAuth as a public browser client (DPoP + PKCE + PAR). */
import type { FetchHandlerObject } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons/syntax';
import {
	configureOAuth,
	createAuthorizationUrl,
	deleteStoredSession,
	finalizeAuthorization,
	getSession,
	OAuthUserAgent
} from '@atcute/oauth-browser-client';
import { config } from '../config';
import { actorResolver, resolveActor } from './identity';
import { loopbackClient } from './oauth-metadata';

export { clientMetadata, loopbackClient } from './oauth-metadata';

let configured = false;

function ensureConfigured(): void {
	if (configured) return;
	let clientId = config.oauthClientId;
	let redirectUri = config.oauthRedirectUri;
	if (!clientId || !redirectUri) {
		// Built without the plugin's values (unit tests): fall back to the page origin.
		({ clientId, redirectUri } = loopbackClient(location.origin, config.oauthScope));
	}
	configureOAuth({
		metadata: { client_id: clientId, redirect_uri: redirectUri },
		identityResolver: actorResolver(),
		storageName: 'tessera-oauth'
	});
	configured = true;
}

/** Resolves the handle (so a typo fails here, with a clear error), then leaves for the authorisation server. */
export async function beginSignIn(handle: string): Promise<void> {
	ensureConfigured();
	const actor = await resolveActor(handle);
	const url = await createAuthorizationUrl({
		target: { type: 'account', identifier: actor.did as ActorIdentifier },
		scope: config.oauthScope
	});
	// Let the browser persist the PKCE/DPoP state before navigating away.
	await new Promise((r) => setTimeout(r, 200));
	location.assign(url);
}

export async function completeSignIn(hashParams: URLSearchParams): Promise<{ did: string }> {
	ensureConfigured();
	const { session } = await finalizeAuthorization(hashParams);
	return { did: session.info.sub };
}

/** The stored session's fetch handler, or null when there is none or it can no longer be used. */
export async function resumeSession(did: string): Promise<FetchHandlerObject | null> {
	ensureConfigured();
	try {
		const session = await getSession(did as Did, { allowStale: true });
		return new OAuthUserAgent(session);
	} catch {
		return null;
	}
}

export async function signOut(did: string): Promise<void> {
	ensureConfigured();
	try {
		const session = await getSession(did as Did, { allowStale: true });
		await new OAuthUserAgent(session).signOut();
	} catch {
		deleteStoredSession(did as Did);
	}
}
