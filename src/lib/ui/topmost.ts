/**
 * Keeps an element in the topmost open modal dialog, or where it was rendered when none is open.
 *
 * Everything outside a modal dialog is inert: drawn, perhaps, but deaf to clicks and hidden from
 * screen readers, even a popover raised above it. A notice that must stay usable over a sheet
 * (§8: notices render above an open directory) has to live inside the sheet.
 */
import type { ActionReturn } from 'svelte/action';

const isModal = (d: HTMLDialogElement) => {
	try {
		return d.isConnected && d.matches(':modal');
	} catch {
		return d.isConnected && d.open;
	}
};

export function topmost(node: HTMLElement): ActionReturn {
	const home = node.parentElement ?? document.body;
	// Opened order: the last modal opened is the one on top.
	const order = [...document.querySelectorAll<HTMLDialogElement>('dialog')].filter(isModal);

	function place() {
		for (let i = order.length - 1; i >= 0; i--) if (!isModal(order[i])) order.splice(i, 1);
		const target = order.at(-1) ?? home;
		if (node.parentElement !== target) target.appendChild(node);
	}

	const observer = new MutationObserver((records) => {
		for (const r of records) {
			if (!(r.target instanceof HTMLDialogElement) || r.type !== 'attributes') continue;
			const i = order.indexOf(r.target);
			if (i >= 0) order.splice(i, 1);
			if (isModal(r.target)) order.push(r.target);
		}
		// A dialog taken out of the page (not just closed) takes the element with it: bring it back.
		place();
	});
	observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
	place();

	return {
		destroy() {
			observer.disconnect();
			node.remove();
		}
	};
}
