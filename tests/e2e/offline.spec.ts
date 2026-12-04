import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery, serveDirectory, type Listing } from './support/tiles';

/** Test builds leave the app's service worker out unless asked: these need it, in charge of the page. */
async function withWorker(page: Page, path: string) {
	await page.addInitScript(() => localStorage.setItem('tessera:test-worker', '1'));
	await page.goto(path);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
	});
}


test('offline after first visit shows pages and banner', async ({ page, context, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: '3home00000001', name: 'Home', tiles: [counter, plain] },
		{ rkey: '3games0000001', name: 'Games', tiles: [] }
	]);
	await useTestSession(page, ALICE);
	// Test builds leave the app's service worker out unless asked: this suite needs it.
	await page.addInitScript(() => localStorage.setItem('tessera:test-worker', '1'));
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
	// The shell is kept once the worker is in charge of the page.
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
	});

	await context.setOffline(true);
	// The emulation lands asynchronously: reload only once the page itself is offline.
	await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
	await page.reload();

	const pages = page.getByRole('navigation', { name: 'Pages' });
	await expect(pages.getByRole('button', { name: 'Home', exact: true })).toBeVisible();
	await expect(pages.getByRole('button', { name: 'Games', exact: true })).toBeVisible();
	await expect(page.getByTestId('offline-banner')).toHaveText(
		'You’re offline. Your pages are shown from this device; tiles need a connection to run.'
	);
	// Tiles can't start, and nothing can be changed.
	await expect(page.locator('[data-testid="slot"][data-slot="0"]')).toContainText('Connect to the internet to run tiles');
	await expect(page.getByRole('button', { name: 'Organise' })).toHaveCount(0);
	await expect(page.getByTestId('plus-slot')).toHaveCount(0);

	// Back online: the banner goes and the tile runs.
	await context.setOffline(false);
	await expect(page.getByTestId('offline-banner')).toHaveCount(0);
	await expect(page.locator('[data-testid="slot"][data-slot="0"]')).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
	// The gallery is fetched again, quietly, and can be changed once more.
	await expect(page.getByRole('button', { name: 'Organise' })).toBeVisible();
	await expect(page.getByText('You’re offline. Showing your last saved gallery.')).toHaveCount(0);
});

test('the directory shows what appmosphe.re lists now, not what it listed last time', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [counter] }]);
	const listing = (tile: typeof COUNTER): Listing => ({ actor: BOB, tile });
	serveDirectory(net, [listing(COUNTER)]);
	await useTestSession(page, ALICE);
	await withWorker(page, '/directory');
	// Asked through the worker this time, which keeps its copy.
	await page.reload();
	const sheet = page.getByRole('dialog', { name: 'Add tiles' });
	await expect(sheet.getByRole('article', { name: 'Counter' })).toBeVisible();

	serveDirectory(net, [listing(PLAIN), listing(COUNTER)]);
	await page.reload();
	await expect(sheet.getByRole('article', { name: 'Plain' })).toBeVisible();
});

test('a picture that failed to load once loads when it can', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [counter] }]);
	const icon = 'https://appmosphe.re/img/did:plc:bob/bafkreiicon';
	serveDirectory(net, [{ actor: BOB, tile: COUNTER, icon }]);
	const png = readFileSync(new URL('../../static/icons/192.png', import.meta.url));
	let down = true;
	let failed = 0;
	await page.context().route(icon, (route) => {
		if (!down) return route.fulfill({ status: 200, contentType: 'image/png', body: png });
		failed++;
		return route.fulfill({ status: 503, body: '' });
	});
	await useTestSession(page, ALICE);
	await withWorker(page, '/directory');
	await page.reload();
	const img = page.getByRole('dialog', { name: 'Add tiles' }).getByRole('article', { name: 'Counter' }).locator('img').first();
	await expect.poll(() => failed).toBeGreaterThan(0);

	down = false;
	await page.reload();
	await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
});
