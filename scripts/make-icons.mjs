// Renders static/favicon.svg into the PWA icon PNGs with the preinstalled Chromium.
import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const svg = await readFile(`${root}static/favicon.svg`, 'utf8');
const PAPER = '#EDEBE6';

/** name, pixel size, fraction of the canvas the mark fills */
/** @type {Array<[string, number, number]>} */
const icons = [
	['192.png', 192, 0.72],
	['512.png', 512, 0.72],
	['maskable-512.png', 512, 0.56], // inside the 80% maskable safe circle
	['apple-touch-180.png', 180, 0.66]
];

await mkdir(`${root}static/icons`, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, fill] of icons) {
	const inner = Math.round(size * fill);
	await page.setViewportSize({ width: size, height: size });
	await page.setContent(
		`<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${PAPER}">` +
			svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
			`</body></html>`
	);
	const png = await page.screenshot({ type: 'png' });
	await writeFile(`${root}static/icons/${name}`, png);
	console.log(`icons/${name} ${png.length} bytes`);
}
await browser.close();
