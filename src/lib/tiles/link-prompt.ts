/**
 * What happens when a tile asks to open a link (spec §5.7, anti-goal A5): the loader's own prompt,
 * which says where in full, starts on Dismiss, ignores presses that come too soon or a pointer that
 * hasn't moved, shows one at a time and none for a moment after a refusal. Tessera adds Copy.
 */
import { linkPrompt, type LinkHandler } from '@dasl/tile-loader/link';

const LABEL = 'This tile wants to open a page on';

export function askBeforeOpening(container: HTMLElement = document.body): LinkHandler {
	// The whole address, however long: the address is where a tile would put what it sends out.
	const prompt = linkPrompt(container, { label: LABEL, maxShown: 8192 });
	return (url, request) => {
		const answer = prompt(url, request);
		if (answer instanceof Promise) dress(container, url);
		return answer;
	};
}

/** Names the dialog just shown and gives it a Copy button, beside Open. */
function dress(container: HTMLElement, url: URL) {
	const dialogs = container.querySelectorAll<HTMLDialogElement>('dialog.tile-link-dialog[open]');
	const dialog = dialogs[dialogs.length - 1];
	if (!dialog || dialog.querySelector('.tile-link-copy')) return;
	dialog.setAttribute('aria-label', `${LABEL} ${url.host || url.protocol}`);
	const open = dialog.querySelector('.tile-link-open');
	if (!open?.parentElement) return;
	const copy = document.createElement('button');
	copy.type = 'button';
	copy.className = 'tile-link-copy';
	copy.textContent = 'Copy';
	copy.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(url.href);
			copy.textContent = 'Copied';
		} catch {
			copy.textContent = 'Couldn’t copy';
		}
	});
	open.before(copy);
}
