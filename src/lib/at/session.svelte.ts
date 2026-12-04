/**
 * The signed-in account, if any. Sessions themselves live in the OAuth client's
 * storage; this store only remembers which DID is signed in.
 */
import { simpleFetchHandler } from '@atcute/client';
import { IdentityError, resolveActor } from './identity';
import { beginSignIn, resumeSession, signOut as oauthSignOut } from './oauth';
import { authedRepo, type RepoWriter } from './repo';

export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'expired';

export const DID_KEY = 'tessera:did';
export const HANDLE_KEY = 'tessera:handle';

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null): void {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		/* storage unavailable */
	}
}

/** Copy for a failed sign-in, by cause. */
export function signInErrorMessage(err: unknown): string {
	if (err instanceof IdentityError && err.kind !== 'network') return 'We couldn’t find that handle.';
	return 'Sign-in failed. Try again.';
}

class Session {
	status = $state<SessionStatus>('loading');
	did = $state<string | undefined>();
	handle = $state<string | undefined>();
	repo = $state.raw<RepoWriter | undefined>();
	#initialised: Promise<void> | undefined;

	/** Restores the session once; later calls wait for the first. */
	init(): Promise<void> {
		this.#initialised ??= this.#restore();
		return this.#initialised;
	}

	/** Re-reads storage (after the OAuth callback stores a new DID). */
	reload(): Promise<void> {
		this.#initialised = this.#restore();
		return this.#initialised;
	}

	async #restore(): Promise<void> {
		// Test builds only: a mock PDS without DPoP. Statically false in production, so it is tree-shaken.
		if (import.meta.env.PUBLIC_E2E === '1') {
			const testDid = read('tessera:test-session');
			if (testDid) {
				// Remembered like a real session's server, so an offline visit still knows the account.
				const actor = await resolveActor(testDid).then(
					(a) => (write('tessera:test-session-actor', JSON.stringify(a)), a),
					(err: unknown) => {
						const kept = read('tessera:test-session-actor');
						if (!kept) throw err;
						return JSON.parse(kept) as Awaited<ReturnType<typeof resolveActor>>;
					}
				);
				this.#signedIn(actor.did, authedRepo(actor.did, simpleFetchHandler({ service: actor.pds })));
				this.handle = actor.handle;
				return;
			}
		}

		const did = read(DID_KEY);
		if (!did) {
			this.status = 'signed-out';
			return;
		}
		this.did = did;
		this.handle = read(HANDLE_KEY) ?? undefined;
		const handler = await resumeSession(did);
		if (!handler) {
			this.status = 'expired';
			return;
		}
		this.#signedIn(did, authedRepo(did, handler));
		void this.#refreshHandle(did);
	}

	#signedIn(did: string, repo: RepoWriter): void {
		this.did = did;
		this.repo = repo;
		this.status = 'signed-in';
	}

	async #refreshHandle(did: string): Promise<void> {
		try {
			const actor = await resolveActor(did);
			if (actor.handle && this.did === did) {
				this.handle = actor.handle;
				write(HANDLE_KEY, actor.handle);
			}
		} catch {
			/* offline: keep the remembered handle */
		}
	}

	/** Leaves for the authorisation server; rejects (without leaving) if the handle can't be found. */
	async signIn(handle: string): Promise<void> {
		await beginSignIn(handle);
	}

	/** Signs in again as the remembered account (after the session expired). */
	async reauthenticate(): Promise<void> {
		await beginSignIn(this.handle ?? this.did ?? '');
	}

	/** Called when a write is refused for want of a valid session. */
	markExpired(): void {
		if (this.status === 'signed-in') {
			this.status = 'expired';
			this.repo = undefined;
		}
	}

	/** Remembers the DID that just finished signing in. */
	remember(did: string): void {
		write(DID_KEY, did);
	}

	async signOut(): Promise<void> {
		const did = this.did;
		const testSession = import.meta.env.PUBLIC_E2E === '1' && read('tessera:test-session') === did;
		if (did && !testSession) await oauthSignOut(did);
		if (import.meta.env.PUBLIC_E2E === '1') write('tessera:test-session', null);
		write(DID_KEY, null);
		write(HANDLE_KEY, null);
		this.did = undefined;
		this.handle = undefined;
		this.repo = undefined;
		this.status = 'signed-out';
	}
}

export const session = new Session();
