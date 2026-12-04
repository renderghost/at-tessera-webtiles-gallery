import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery } from './support/tiles';

const PAGE = 'host.renderg.tessera.page';
const GALLERY = 'host.renderg.tessera.gallery';

async function seed(net: MockAtNetwork, pages: { rkey: string; name: string; tiles: number }[]) {
	const uris = [await publishTile(net, BOB, PLAIN), await publishTile(net, BOB, COUNTER)];
	seedGallery(
		net,
		ALICE,
		pages.map((p) => ({ rkey: p.rkey, name: p.name, tiles: uris.slice(0, p.tiles) }))
	);
}

const pagesNav = (page: Page) => page.getByRole('navigation', { name: 'Pages' });
const pageButton = (page: Page, name: string) => pagesNav(page).getByRole('button', { name, exact: true });
const galleryOrder = (net: MockAtNetwork) => (net.record(ALICE.did, GALLERY, 'self')?.value as { pages: string[] } | undefined)?.pages ?? [];
const pageName = (net: MockAtNetwork, uri: string) => (net.record(ALICE.did, PAGE, uri.split('/').pop()!)?.value as { name: string }).name;

async function open(page: Page) {
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

test('add page and rename inline', async ({ page, net }) => {
	await seed(net, [{ rkey: '3home00000001', name: 'Home', tiles: 1 }]);
	await open(page);
	await pagesNav(page).getByRole('button', { name: 'New page' }).click();
	const field = pagesNav(page).getByRole('textbox', { name: 'Page name' });
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('New page');
	await field.fill('Games');
	await field.press('Enter');
	await expect(field).toBeHidden();
	await expect(pageButton(page, 'Games')).toHaveAttribute('aria-current', 'page');
	await expect.poll(() => galleryOrder(net).length).toBe(2);
	await expect.poll(() => pageName(net, galleryOrder(net)[1])).toBe('Games');
	await expect(page.getByTestId('announcer')).toContainText('Games');
});

test('rename via double-click persists after reload', async ({ page, net }) => {
	await seed(net, [
		{ rkey: '3home00000001', name: 'Home', tiles: 1 },
		{ rkey: '3games0000001', name: 'Games', tiles: 0 }
	]);
	await open(page);
	await pageButton(page, 'Home').dblclick();
	const field = pagesNav(page).getByRole('textbox', { name: 'Page name' });
	await field.fill('Start');
	await field.press('Enter');
	await expect(pageButton(page, 'Start')).toBeVisible();
	await expect.poll(() => (net.record(ALICE.did, PAGE, '3home00000001')?.value as { name: string }).name).toBe('Start');

	// Escape cancels; an empty name reverts.
	await pageButton(page, 'Games').dblclick();
	await field.fill('Nope');
	await field.press('Escape');
	await expect(pageButton(page, 'Games')).toBeVisible();
	await pageButton(page, 'Games').dblclick();
	await field.fill('   ');
	await field.press('Enter');
	await expect(pageButton(page, 'Games')).toBeVisible();

	await page.reload();
	await expect(pageButton(page, 'Start')).toBeVisible();
});

test('delete page confirms with tile count', async ({ page, net }) => {
	await seed(net, [
		{ rkey: '3home00000001', name: 'Home', tiles: 1 },
		{ rkey: '3games0000001', name: 'Games', tiles: 2 }
	]);
	await open(page);
	await pageButton(page, 'Games').click();
	await pageButton(page, 'Games').click({ button: 'right' });
	const menu = page.getByRole('menu');
	// Up and down on the side rail, left and right on the phone's bottom bar; Games is last.
	await expect(menu.getByRole('menuitem')).toHaveText(['Rename', 'Emoji', /Move (up|left)/, /Move (down|right)\s*Already last/, 'Delete page']);
	await menu.getByRole('menuitem', { name: 'Delete page' }).click();
	const confirm = page.getByRole('dialog', { name: 'Delete ‘Games’ and its 2 tiles?' });
	await expect(confirm).toBeVisible();
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(pageButton(page, 'Games')).toBeVisible();

	await pageButton(page, 'Games').click({ button: 'right' });
	await menu.getByRole('menuitem', { name: 'Delete page' }).click();
	await confirm.getByRole('button', { name: 'Delete page' }).click();
	await expect(pageButton(page, 'Games')).toHaveCount(0);
	await expect(pageButton(page, 'Home')).toHaveAttribute('aria-current', 'page');
	await expect.poll(() => net.record(ALICE.did, PAGE, '3games0000001')).toBeUndefined();
	await expect.poll(() => galleryOrder(net)).toEqual([`at://${ALICE.did}/${PAGE}/3home00000001`]);
});

test('deleting last page leaves Home', async ({ page, net }) => {
	await seed(net, [{ rkey: '3work00000001', name: 'Work', tiles: 1 }]);
	await open(page);
	await pageButton(page, 'Work').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Delete page' }).click();
	await page.getByRole('dialog', { name: 'Delete ‘Work’ and its 1 tile?' }).getByRole('button', { name: 'Delete page' }).click();
	await expect(pageButton(page, 'Home')).toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('plus-card')).toContainText('Add your first tile');
	await expect.poll(() => net.record(ALICE.did, PAGE, '3work00000001')).toBeUndefined();
	await expect.poll(() => galleryOrder(net)).toEqual([]);
	expect([...(net.repos.get(ALICE.did)?.get(PAGE)?.keys() ?? [])]).toEqual([]);
});

test('the page menu works from the keyboard', async ({ page, net }) => {
	await seed(net, [
		{ rkey: '3home00000001', name: 'Home', tiles: 1 },
		{ rkey: '3empty0000001', name: 'Empty', tiles: 0 }
	]);
	await open(page);
	await pageButton(page, 'Empty').focus();
	await page.keyboard.press('Shift+F10');
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(menu.getByRole('menuitem', { name: 'Emoji' })).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await expect(menu.getByRole('menuitem', { name: 'Delete page' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(pageButton(page, 'Empty')).toBeFocused();
	// The stage didn't take the arrow key while the menu was open.
	await expect(pageButton(page, 'Home')).toHaveAttribute('aria-current', 'page');

	await page.keyboard.press('Shift+F10');
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog', { name: 'Delete ‘Empty’?' })).toBeVisible();
});

test('long-press on a page opens its menu', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'touch only');
	await seed(net, [
		{ rkey: '3home00000001', name: 'Home', tiles: 1 },
		{ rkey: '3games0000001', name: 'Games', tiles: 0 }
	]);
	await open(page);
	const box = (await pageButton(page, 'Games').boundingBox())!;
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
	await page.waitForTimeout(700);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect(page.getByRole('menu').getByRole('menuitem', { name: 'Rename' })).toBeVisible();
	// The long-press didn't also select the page.
	await expect(pageButton(page, 'Home')).toHaveAttribute('aria-current', 'page');
});

test('set page emoji shows in rail', async ({ page, net }) => {
	await seed(net, [
		{ rkey: '3home00000001', name: 'Home', tiles: 1 },
		{ rkey: '3games0000001', name: 'Games', tiles: 0 }
	]);
	await open(page);
	await expect(pageButton(page, 'Games')).toHaveText('G');
	await pageButton(page, 'Games').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Emoji' }).click();
	const picker = page.getByRole('dialog', { name: 'Choose an emoji for Games' });
	await expect(picker).toBeVisible();
	await picker.getByRole('searchbox', { name: 'Search emoji' }).fill('game');
	await picker.getByRole('gridcell', { name: 'video game' }).click();
	await expect(picker).toBeHidden();
	await expect(pageButton(page, 'Games')).toHaveText('🎮');
	await expect(pageButton(page, 'Games')).toBeFocused();
	await expect.poll(() => (net.record(ALICE.did, PAGE, '3games0000001')?.value as { emoji?: string }).emoji).toBe('🎮');

	// Recents remember it; the grid answers to arrow keys; Remove clears it.
	await pageButton(page, 'Games').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Emoji' }).click();
	await expect(picker.getByRole('grid', { name: 'Recently used' }).getByRole('gridcell', { name: 'video game' })).toBeVisible();
	await picker.getByRole('searchbox', { name: 'Search emoji' }).press('ArrowDown');
	await expect(picker.getByRole('gridcell').first()).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(picker.getByRole('gridcell').nth(1)).toBeFocused();
	await picker.getByRole('button', { name: 'Remove emoji' }).click();
	await expect(pageButton(page, 'Games')).toHaveText('G');
	await expect.poll(() => (net.record(ALICE.did, PAGE, '3games0000001')?.value as { emoji?: string }).emoji).toBeUndefined();
});
