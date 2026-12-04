import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery } from './support/tiles';

const live = (page: Page) => expect(page.locator('[data-testid="slot"][data-slot="0"]')).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
const dots = (page: Page) => page.locator('[data-testid="updated-dot"]:visible');

test('updated tile shows dot once', async ({ page, net }, info) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [counter, plain] }]);
	await useTestSession(page, ALICE);

	// First sighting on this device: nothing to say.
	await page.goto('/');
	await live(page);
	await page.waitForTimeout(500);
	await expect(dots(page)).toHaveCount(0);

	// Its author publishes a new version.
	await publishTile(net, BOB, { ...COUNTER, html: COUNTER.html.replace('Add one', 'Add two') });
	await page.reload();
	await live(page);
	await expect(dots(page).first()).toBeVisible();
	if (info.project.name === 'desktop') await expect(page.getByRole('tab', { name: 'Counter', exact: true })).toHaveAccessibleDescription('Updated');
	else await expect(page.getByTestId('dots-name')).toHaveText('Counter, updated');

	// Seen once it has been on screen for a moment, and not again.
	await expect(dots(page)).toHaveCount(0, { timeout: 5_000 });
	await page.reload();
	await live(page);
	await page.waitForTimeout(2_500);
	await expect(dots(page)).toHaveCount(0);
});

test('an update the person hasn’t looked at stays news', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [counter] }]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await live(page);
	await page.waitForTimeout(500);

	await publishTile(net, BOB, { ...COUNTER, html: COUNTER.html.replace('Add one', 'Add two') });
	await page.reload();
	await live(page);
	await expect(dots(page).first()).toBeVisible();
	// Gone before it counted as seen: still there next time.
	await page.reload();
	await live(page);
	await expect(dots(page).first()).toBeVisible();
});

test('a changed tile says so before it’s opened', async ({ page, net }, info) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [counter, plain] }]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await live(page);
	// Both are on record as seen, though only Counter was opened.
	await expect.poll(() => net.calls.filter((c) => c.method === 'com.atproto.repo.getRecord' && c.params.get('rkey') === PLAIN.rkey).length).toBeGreaterThan(0);
	await page.waitForTimeout(500);

	await publishTile(net, BOB, { ...PLAIN, html: PLAIN.html.replace('Nothing to see', 'Something new') });
	await page.reload();
	await live(page);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '0');
	if (info.project.name === 'desktop') await expect(page.getByRole('tab', { name: 'Plain', exact: true })).toHaveAccessibleDescription('Updated');
	else await expect(page.locator('.dot.updated')).toHaveCount(1);
});
