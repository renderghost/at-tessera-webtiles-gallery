/**
 * Whether the browser thinks it has a connection (§10). `navigator.onLine` can say yes on a network
 * that reaches nothing, but a no is reliable, and that is what the offline banner needs.
 */
class Connection {
	online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('online', () => (this.online = true));
		window.addEventListener('offline', () => (this.online = false));
	}
}

export const connection = new Connection();
