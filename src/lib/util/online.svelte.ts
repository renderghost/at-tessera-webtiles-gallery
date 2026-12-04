/** Whether the browser believes it is online. */
class Online {
	current = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('online', () => (this.current = true));
		window.addEventListener('offline', () => (this.current = false));
	}
}

export const online = new Online();
