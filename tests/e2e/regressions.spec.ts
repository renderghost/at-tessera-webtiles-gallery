/**
 * Edits that once lost data, crashed, or shut someone out (the M2 review). Each test names the way in.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery } from './support/tiles';

const HOME = '3home00000001';
const GAMES = '3games0000001';
const WORK = '3work00000001';
const PAGE = 'host.renderg.tessera.page';
const GALLERY = 'host.renderg.tessera.gallery';

const pageValue = (net: MockAtNetwork, rkey: string) => net.record(ALICE.did, PAGE, rkey)?.value as { name: string; tiles: { id: string; uri: string }[] } | undefined;
const uris = (net: MockAtNetwork, rkey: string) => pageValue(net, rkey)?.tiles.map((t) => t.uri);
const galleryOrder = (net: MockAtNetwork) => (net.record(ALICE.did, GALLERY, 'self')?.value as { pages: string[] } | undefined)?.pages.map((u) => u.split('/').pop());
const writes = (net: MockAtNetwork) => net.calls.filter((c) => c.method === 'com.atproto.repo.putRecord' || c.method === 'com.atproto.repo.applyWrites').length;
const rail = (page: Page) => page.getByRole('navigation', { name: 'Pages' });
const disclosure = (sheet: Locator, name: string) => sheet.getByRole('button', { name: `Tiles on ${name}` });

function pageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	return errors;
}

async function open(page: Page) {
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

async function organise(page: Page) {
	await page.getByRole('button', { name: 'Organise' }).click();
	const sheet = page.getByRole('dialog', { name: 'Organise' });
	await expect(sheet).toBeVisible();
	return sheet;
}

test('two pages with the same name can each be moved to', async ({ page, net }) => {
	const errors = pageErrors(page);
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter] },
		{ rkey: GAMES, name: 'New page', tiles: [] },
		{ rkey: WORK, name: 'New page', tiles: [] }
	]);
	await open(page);
	const sheet = await organise(page);
	await disclosure(sheet, 'Home').click();
	await sheet.getByRole('button', { name: 'Move Counter to…' }).click();
	const menu = page.getByRole('menu', { name: 'Move Counter to' });
	await expect(menu.getByRole('menuitem', { name: 'New page' })).toHaveCount(2);
	await menu.getByRole('menuitem', { name: 'New page' }).nth(1).click();
	await expect.poll(() => uris(net, WORK)).toEqual([counter]);
	expect(uris(net, GAMES)).toEqual([]);
	expect(errors).toEqual([]);
});

test('first run: adding a page keeps Home', async ({ page, net }) => {
	await open(page);
	await expect(rail(page).getByRole('button', { name: 'Home', exact: true })).toBeVisible();
	await rail(page).getByRole('button', { name: 'New page' }).click();
	await page.getByRole('dialog', { name: 'Your gallery is public' }).getByRole('button', { name: 'Make my gallery' }).click();
	await rail(page).getByRole('textbox', { name: 'Page name' }).press('Enter');

	await expect.poll(() => galleryOrder(net)?.length).toBe(2);
	const names = galleryOrder(net)!.map((rkey) => pageValue(net, rkey!)?.name);
	expect(names).toEqual(['Home', 'New page']);
	await expect(rail(page).getByRole('button', { name: 'Home', exact: true })).toBeVisible();
});

test('a full page takes no moved tile, and the tile stays put', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	const many = Array.from({ length: 500 }, (_, i) => `at://${BOB.did}/ing.dasl.masl/3zz${String(i).padStart(10, '0')}`);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter, plain] },
		{ rkey: WORK, name: 'Archive', tiles: many }
	]);
	await open(page);
	const sheet = await organise(page);
	await disclosure(sheet, 'Home').click();
	await sheet.getByRole('button', { name: 'Move Counter to…' }).click();
	const archive = page.getByRole('menu', { name: 'Move Counter to' }).getByRole('menuitem', { name: /^Archive/ });
	await expect(archive).toHaveAttribute('aria-disabled', 'true');
	await expect(archive).toContainText('Full');
	const before = writes(net);
	await archive.click({ force: true });
	await page.waitForTimeout(300);
	expect(writes(net)).toBe(before);
	expect(uris(net, HOME)).toEqual([counter, plain]);
	expect(uris(net, WORK)).toHaveLength(500);
});

test('the session ending is announced, and focus goes to Sign in again', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter] },
		{ rkey: GAMES, name: 'Games', tiles: [] }
	]);
	await open(page);
	const sheet = await organise(page);
	net.refuse = (m) => (m === 'com.atproto.repo.putRecord' || m === 'com.atproto.repo.applyWrites' ? { status: 401, error: 'ExpiredToken' } : undefined);
	const name = sheet.getByRole('textbox', { name: 'Rename Games' });
	await name.fill('Play');
	await name.press('Enter');

	await expect(page.getByTestId('reauth')).toBeVisible();
	await expect(sheet).toBeHidden();
	await expect(page.getByTestId('announcer')).toContainText('Your session has ended');
	await expect(page.getByRole('button', { name: 'Sign in again' })).toBeFocused();
});

test('pages and tiles reorder without dragging', async ({ page, net }, info) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter, plain] },
		{ rkey: GAMES, name: 'Games', tiles: [] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await open(page);
	const sheet = await organise(page);

	// Organise: each handle is also a button with the moves on it.
	await sheet.getByRole('button', { name: 'Reorder Games' }).click();
	const pageMenu = page.getByRole('menu', { name: 'Move Games' });
	await expect(pageMenu.getByRole('menuitem', { name: 'Move down' })).toBeVisible();
	await pageMenu.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => galleryOrder(net)).toEqual([GAMES, HOME, WORK]);
	await expect(sheet.getByTestId('announcer')).toContainText('Moved page Games to position 1 of 3');

	await disclosure(sheet, 'Home').click();
	await sheet.getByRole('button', { name: 'Reorder Plain' }).click();
	const tileMenu = page.getByRole('menu', { name: 'Move Plain' });
	await expect(tileMenu.getByRole('menuitem', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true');
	await tileMenu.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => uris(net, HOME)).toEqual([plain, counter]);
	await sheet.getByRole('button', { name: 'Done' }).click();

	if (info.project.name !== 'desktop') return;
	// The tab and page menus have them too.
	await page.getByRole('tab', { name: 'Counter', exact: true }).click({ button: 'right' });
	await page.getByRole('menu', { name: 'Counter tile' }).getByRole('menuitem', { name: 'Move left' }).click();
	await expect.poll(() => uris(net, HOME)).toEqual([counter, plain]);
	await rail(page).getByRole('button', { name: 'Work', exact: true }).click({ button: 'right' });
	await page.getByRole('menu').getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => galleryOrder(net)).toEqual([GAMES, WORK, HOME]);
});

test('a press that leaves the list leaves no drag behind', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'a mouse on the side rail');
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [plain] },
		{ rkey: GAMES, name: 'Games', tiles: [] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await open(page);
	const home = (await rail(page).getByRole('button', { name: 'Home', exact: true }).boundingBox())!;
	// Pressed at the button's edge, and out of the list in one move.
	await page.mouse.move(home.x + home.width - 1, home.y + home.height / 2);
	await page.mouse.down();
	await page.mouse.move(home.x + home.width + 200, home.y + home.height / 2);
	await page.mouse.up();
	// Later, a hover and a click on the rail.
	await page.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 4 });
	await page.mouse.move(home.x + home.width / 2, home.y + home.height / 2 + 120, { steps: 8 });
	await expect(page.locator('.sort-ghost')).toHaveCount(0);
	const before = writes(net);
	await page.mouse.down();
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(writes(net)).toBe(before);
	expect(galleryOrder(net)).toEqual([HOME, GAMES, WORK]);
});

test('Enter that confirms an input method’s conversion doesn’t save the name', async ({ page, net }, info) => {
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [] },
		{ rkey: GAMES, name: 'Games', tiles: [] }
	]);
	await open(page);
	const composingEnter = (field: Locator) =>
		field.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));

	const sheet = await organise(page);
	const field = sheet.getByRole('textbox', { name: 'Rename Games' });
	await field.fill('げーむ');
	await composingEnter(field);
	await page.waitForTimeout(300);
	expect(pageValue(net, GAMES)?.name).toBe('Games');
	await expect(field).toBeFocused();
	await field.fill('ゲーム');
	await field.press('Enter');
	await expect.poll(() => pageValue(net, GAMES)?.name).toBe('ゲーム');
	await sheet.getByRole('button', { name: 'Done' }).click();

	if (info.project.name !== 'desktop') return;
	// The rail's inline field too.
	await rail(page).getByRole('button', { name: 'Home', exact: true }).click({ button: 'right' });
	await page.getByRole('menu').getByRole('menuitem', { name: 'Rename' }).click();
	const inline = rail(page).getByRole('textbox', { name: 'Page name' });
	await inline.fill('ほーむ');
	await composingEnter(inline);
	await page.waitForTimeout(300);
	await expect(inline).toBeVisible();
	expect(pageValue(net, HOME)?.name).toBe('Home');
});
