import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, SMALL, publishTile, seedGallery, tileUri } from './support/tiles';

async function twoPages(net: MockAtNetwork, owner = ALICE) {
	const plain = await publishTile(net, BOB, PLAIN);
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, owner, [
		{ rkey: '3home00000001', name: 'Home', emoji: '🏠', tiles: [plain] },
		{ rkey: '3games0000001', name: 'Games', tiles: [counter, plain] }
	]);
}

const stageReady = (page: Page) => expect(page.getByTestId('stage')).toBeVisible();

test('signed-out landing shows sign-in and browse', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Your gallery of web tiles' })).toBeVisible();
	await expect(page.getByText('Collect web tiles from across the Atmosphere into pages of your own.')).toBeVisible();
	await expect(page.getByRole('combobox', { name: 'Your handle' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Browse tiles' })).toHaveAttribute('href', '/directory');
});

test('public gallery is read-only', async ({ page, net }) => {
	await twoPages(net, BOB);
	await page.goto('/@bob.test');
	await expect(page.getByRole('heading', { name: '@bob.test’s tiles' })).toBeVisible();
	await stageReady(page);
	await expect(page.getByTestId('slot')).toHaveCount(1);
	await expect(page.getByTestId('plus-slot')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'New page' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Games' })).toBeVisible();
});

test('a public gallery’s header keeps every control on one line, the view toggle included', async ({ page, net }) => {
	const small = await publishTile(net, BOB, SMALL);
	seedGallery(net, BOB, [{ rkey: '3home00000001', name: 'Home', tiles: [small] }]);
	await page.goto('/@bob.test');
	await stageReady(page);
	await expect(page.getByRole('button', { name: 'Actual size' })).toBeVisible();
	const signIn = page.getByRole('banner').getByRole('link', { name: 'Sign in' });
	// The lines its words are set on.
	const lines = await signIn.evaluate((el) => {
		const range = document.createRange();
		range.selectNodeContents(el);
		return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
	});
	expect(lines).toBe(1);
});

test('a missing tile in a public gallery offers no Remove', async ({ page, net }) => {
	seedGallery(net, BOB, [{ rkey: '3home00000001', name: 'Home', tiles: [tileUri(BOB, { rkey: '3gone00000001' })] }]);
	await page.goto('/@bob.test');
	await expect(page.getByText('This tile is no longer available.')).toBeVisible();
	await expect(page.getByTestId('slot').getByRole('button')).toHaveCount(0);
});

test('a public page can be linked to directly', async ({ page, net }) => {
	await twoPages(net, BOB);
	await page.goto('/@bob.test/3games0000001');
	await stageReady(page);
	await expect(page.getByRole('button', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('slot')).toHaveCount(2);
	// Not running yet, and not in the directory feed: named from its own record.
	await expect(page.getByRole('group', { name: '2 of 2: Plain' })).toBeVisible();
});

test('an unknown gallery says so', async ({ page, net }) => {
	void net;
	await page.goto('/@nobody.test');
	await expect(page.getByText('We couldn’t find that gallery.')).toBeVisible();
});

test('↓ moves to next page and announces it', async ({ page, net }) => {
	await twoPages(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await stageReady(page);
	await expect(page.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('button', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('announcer')).toHaveText('Page Games, 2 of 2');
	await expect(page.getByTestId('slot')).toHaveCount(2);
});

test('the last page and tile are restored', async ({ page, net }) => {
	await twoPages(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await stageReady(page);
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('button', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
	await page.keyboard.press('ArrowRight');
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
	await page.reload();
	await expect(page.getByRole('button', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
});

test('tabs on desktop, dots on iPhone', async ({ page, net }, info) => {
	await twoPages(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await stageReady(page);
	if (info.project.name === 'iphone') {
		await expect(page.getByTestId('dots-bar')).toBeVisible();
		await expect(page.getByTestId('tab-strip')).toHaveCount(0);
		await expect(page.getByTestId('bottom-bar')).toBeVisible();
		await expect(page.getByTestId('dots-name')).toHaveText('Plain', { timeout: 20_000 });
	} else {
		await expect(page.getByRole('tablist', { name: 'Tiles on Home' })).toBeVisible();
		await expect(page.getByTestId('dots-bar')).toHaveCount(0);
		await expect(page.getByTestId('rail')).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Plain' })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
	}
});

test('first run shows Add your first tile', async ({ page, net }) => {
	void net; // installs the mock network: an empty repo for Alice
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('plus-card')).toBeVisible();
	await expect(page.getByText('Add your first tile')).toBeVisible();
});

test('the gallery shows its shape while it loads', async ({ page, net }) => {
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: '3home00000001', name: 'Home', tiles: [plain] }]);
	let release!: () => void;
	const held = new Promise<void>((r) => (release = r));
	// Registered after the mock, so it answers first: hold the gallery's records back.
	await page.route('**/xrpc/com.atproto.repo.listRecords**', async (route) => {
		await held;
		await route.fallback();
	});
	await useTestSession(page, ALICE);
	await page.goto('/');
	const skeleton = page.getByTestId('gallery-skeleton');
	await expect(skeleton).toBeVisible();
	await expect(skeleton).toHaveAttribute('aria-busy', 'true');
	await expect(skeleton).toHaveAccessibleName('Loading your gallery');
	release();
	await expect(page.getByTestId('stage')).toBeVisible();
	await expect(skeleton).toHaveCount(0);
});
