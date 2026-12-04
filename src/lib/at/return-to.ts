/** Where to land after an OAuth round trip: a same-origin path only, used once. */
export const RETURN_KEY = 'tessera:return';

/** `value` if it is a path on this site; otherwise `/`. Refuses `//host` and `/\host`, which browsers treat as other sites. */
export function safeReturnPath(value: unknown): string {
	if (typeof value !== 'string' || !value.startsWith('/')) return '/';
	if (value.startsWith('//') || value.startsWith('/\\')) return '/';
	return value;
}

export function rememberReturn(path: string): void {
	try {
		sessionStorage.setItem(RETURN_KEY, safeReturnPath(path));
	} catch {
		/* storage blocked: sign-in lands on / */
	}
}

export function takeReturn(): string {
	try {
		const value = sessionStorage.getItem(RETURN_KEY);
		sessionStorage.removeItem(RETURN_KEY);
		return safeReturnPath(value);
	} catch {
		return '/';
	}
}
