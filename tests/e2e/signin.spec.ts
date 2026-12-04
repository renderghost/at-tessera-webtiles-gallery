import { expect, test } from './support/fixtures';
import { ALICE, BOB } from './support/network';
import { PLAIN, publishTile, seedGallery } from './support/tiles';
import { useTestSession } from './support/test-session';

test('invalid handle shows an error', async ({ page, net }) => {
	void net;
	await page.goto('/');
	await page.getByLabel('Your handle').fill('nobody.test');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('We couldn’t find that handle.');
	await expect(page).toHaveURL(/\/$/);
});

test('an empty handle asks for one', async ({ page, net }) => {
	void net;
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('Enter your handle to sign in.');
});

test('test session shows signed-in state', async ({ page, net }) => {
	void net;
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('account-handle')).toHaveText('@alice.test');
	await page.getByRole('button', { name: 'Settings for @alice.test' }).click();
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page.getByLabel('Your handle')).toBeVisible();
});

test('a session that ends mid-edit keeps the gallery on screen, read-only', async ({ page, net }) => {
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [plain] }]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
	const frame = page.locator('.frame-wrap iframe').first();
	await expect(frame).toBeAttached();
	const before = await frame.elementHandle();
	net.refuse = (method) => (method.startsWith('com.atproto.repo.') && method !== 'com.atproto.repo.getRecord' && method !== 'com.atproto.repo.listRecords' ? { status: 401, error: 'ExpiredToken' } : undefined);
	await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Home', exact: true }).dblclick();
	const field = page.getByRole('textbox', { name: 'Page name' });
	await field.fill('Start');
	await field.press('Enter');
	await expect.poll(() => net.calls.some((c) => c.method === 'com.atproto.repo.putRecord')).toBe(true);
	await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
	await expect(page.getByTestId('stage')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Your gallery of web tiles' })).toHaveCount(0);
	await expect(page.getByTestId('plus-slot')).toHaveCount(0);
	// The live tile was never torn down.
	expect(await frame.elementHandle().then((h) => h?.evaluate((el, b) => el === b, before))).toBe(true);
});

test('a session that ended while away shows the gallery read-only', async ({ page, net }) => {
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [plain] }]);
	await page.addInitScript((did) => localStorage.setItem('tessera:did', did), ALICE.did);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
	await expect(page.getByTestId('slot')).toHaveCount(1);
	await expect(page.getByTestId('plus-slot')).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Your gallery of web tiles' })).toHaveCount(0);
});
