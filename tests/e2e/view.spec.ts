/**
 * A tile's view (issue #5): Fill by default; Actual size for a tile that declares one. The owner's choice
 * is saved with the page; a visitor's is their own and isn't.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockActor, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { PLAIN, SMALL, publishTile, seedGallery, serveDirectory } from './support/tiles';

const HOME = '3home00000001';
const PAGE = 'host.renderg.tessera.page';
const key = (i: number) => `${HOME}-e${i}`;
const stage = (page: Page) => page.getByTestId('stage');
const slot = (page: Page, i: number) => page.locator(`[data-testid="slot"][data-key="${key(i)}"]`);
const frameOf = (page: Page, i: number) => page.locator(`.frame-wrap[data-key="${key(i)}"] iframe`);
const toggle = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Actual size' });
const savedViews = (net: MockAtNetwork, owner: MockActor) =>
	(net.record(owner.did, PAGE, HOME)?.value as { tiles: { view?: string }[] }).tiles.map((t) => t.view);
/** The tile's width on screen, to the pixel. */
const frameWidth = async (page: Page, i: number) => Math.round((await frameOf(page, i).boundingBox())?.width ?? 0);

async function seed(net: MockAtNetwork, owner: MockActor) {
	const small = await publishTile(net, BOB, SMALL);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, owner, [{ rkey: HOME, name: 'Home', tiles: [small, plain] }]);
}

async function liveAt(page: Page, index: number) {
	await expect(stage(page)).toHaveAttribute('data-index', String(index));
	await expect(stage(page)).toHaveAttribute('data-settled', 'true');
	await expect(slot(page, index)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

async function openOwn(page: Page, net: MockAtNetwork) {
	await seed(net, ALICE);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await liveAt(page, 0);
}

test('the owner shows a tile at its actual size, and it stays that way', async ({ page, net }) => {
	await openOwn(page, net);
	const card = Math.round((await slot(page, 0).boundingBox())!.width);
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
	expect(await frameWidth(page, 0)).toBe(card);

	await toggle(page).click();
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => frameWidth(page, 0)).toBe(560);
	await expect(page.getByTestId('announcer')).toContainText('Small Fixed now shows at its actual size');
	await expect.poll(() => savedViews(net, ALICE)).toEqual(['actual', undefined]);

	await page.reload();
	await liveAt(page, 0);
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => frameWidth(page, 0)).toBe(560);

	await toggle(page).click();
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
	await expect.poll(() => frameWidth(page, 0)).toBe(card);
	await expect.poll(() => savedViews(net, ALICE)).toEqual([undefined, undefined]);
});

test('a view chosen while the tile is still starting is the one it runs at', async ({ page, net, context }) => {
	// The directory knows the tile's size, so the toggle shows before the tile has started.
	serveDirectory(net, [
		{ actor: BOB, tile: SMALL },
		{ actor: BOB, tile: PLAIN }
	]);
	let release = () => {};
	const held = new Promise<void>((r) => (release = r));
	await context.route(/com\.atproto\.repo\.getRecord.*collection=ing\.dasl\.masl/, async (route) => {
		await held;
		await route.fallback();
	});
	await seed(net, ALICE);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(slot(page, 0)).toHaveAttribute('data-state', 'loading');
	await toggle(page).click();
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
	release();
	await liveAt(page, 0);
	await expect.poll(() => frameWidth(page, 0)).toBe(560);
});

test('an owner who can’t save is offered no view to change', async ({ page, net, context }) => {
	await openOwn(page, net);
	await expect(toggle(page)).toBeVisible();
	await context.setOffline(true);
	await expect(toggle(page)).toHaveCount(0);
	await context.setOffline(false);
	await expect(toggle(page)).toBeVisible();
});

test('a tile that declares no size has no view to choose', async ({ page, net }) => {
	await openOwn(page, net);
	await expect(toggle(page)).toBeVisible();
	await page.getByRole('banner').click({ position: { x: 4, y: 4 } });
	await page.keyboard.press('ArrowRight');
	await liveAt(page, 1);
	await expect(toggle(page)).toHaveCount(0);
});

test('a visitor can flip a tile for themselves, and nothing is saved', async ({ page, net }) => {
	await seed(net, BOB);
	await page.goto('/@bob.test');
	await liveAt(page, 0);
	await toggle(page).click();
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => frameWidth(page, 0)).toBe(560);
	expect(savedViews(net, BOB)).toEqual([undefined, undefined]);

	await page.reload();
	await liveAt(page, 0);
	await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
});

test('the tile menu offers Actual size, then Fill the card', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'the tab strip is the larger screens’');
	await openOwn(page, net);
	const tab = page.getByRole('tab', { name: 'Small Fixed', exact: true });
	const menu = page.getByRole('menu', { name: 'Small Fixed tile' });

	await tab.click({ button: 'right' });
	await menu.getByRole('menuitem', { name: 'Actual size' }).click();
	await expect.poll(() => savedViews(net, ALICE)).toEqual(['actual', undefined]);

	await tab.click({ button: 'right' });
	await expect(menu.getByRole('menuitem', { name: 'Actual size' })).toHaveCount(0);
	await menu.getByRole('menuitem', { name: 'Fill the card' }).click();
	await expect.poll(() => savedViews(net, ALICE)).toEqual([undefined, undefined]);
});
