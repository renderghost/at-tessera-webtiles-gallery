/** The room a classic scroll bar takes, in CSS pixels: 0 where scroll bars are overlays (phones, most Macs). */
let measured: number | undefined;

export function scrollbarWidth(): number {
	if (measured !== undefined) return measured;
	if (typeof document === 'undefined' || !document.body) return 0;
	const probe = document.createElement('div');
	Object.assign(probe.style, { position: 'absolute', top: '-9999px', width: '100px', height: '100px', overflowY: 'scroll', visibility: 'hidden' });
	document.body.appendChild(probe);
	measured = Math.max(0, probe.offsetWidth - probe.clientWidth);
	probe.remove();
	return measured;
}
