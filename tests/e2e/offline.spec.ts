import { expect, test } from './support/fixtures';
import { ALICE, BOB } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery } from './support/tiles';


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
