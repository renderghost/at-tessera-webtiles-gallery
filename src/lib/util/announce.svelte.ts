/** One polite live region for the whole app: navigation, reorders, adds and removals (spec §12). */
class Announcer {
	message = $state('');
	/** Live regions inside open modal sheets. While any is mounted, the page's own (inert behind the sheet) steps aside. */
	scoped = $state(0);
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
