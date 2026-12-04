/** One polite live region for the whole app: navigation, reorders, adds and removals (spec §12). */
class Announcer {
	message = $state('');
	/**
	 * Live regions inside open modal dialogs, oldest first. Only the newest speaks (the rest are
	 * inert behind it), and while any is open the page's own steps aside.
	 */
	scopes = $state.raw<symbol[]>([]);
	#timer: ReturnType<typeof setTimeout> | undefined;

	say(message: string): void {
		// Clearing first makes a repeated message announce again.
		this.message = '';
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => (this.message = message), 60);
	}
}

export const announcer = new Announcer();

export function announce(message: string): void {
	announcer.say(message);
}
