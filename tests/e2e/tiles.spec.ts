import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, WIDE, publishTile, seedGallery, tileFrame, tileUri, type FixtureTile, type SeedPage } from './support/tiles';

const HOME = '3home00000001';
const GAMES = '3games0000001';
const WORK = '3work00000001';
const PAGE = 'host.renderg.tessera.page';
const GALLERY = 'host.renderg.tessera.gallery';

async function open(page: Page, net: MockAtNetwork, pages: (Omit<SeedPage, 'tiles'> & { tiles: FixtureTile[] })[]) {
	const published = new Map<FixtureTile, string>();
	for (const p of pages) for (const t of p.tiles) if (!published.has(t)) published.set(t, await publishTile(net, BOB, t));
	seedGallery(
		net,
		ALICE,
		pages.map((p) => ({ ...p, tiles: p.tiles.map((t) => published.get(t)!) }))
	);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

const desktopOnly = (name: string) => test.skip(name !== 'desktop', 'the tab strip and side rail are the larger screens’');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const tabNames = (page: Page) => page.getByTestId('tab-strip').locator('.name');
const pageButton = (page: Page, name: string) => page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name, exact: true });
const pageTiles = (net: MockAtNetwork, rkey: string) =>
	(net.record(ALICE.did, PAGE, rkey)?.value as { tiles: { id: string; uri: string; label?: string; emoji?: string }[] }).tiles;
const galleryOrder = (net: MockAtNetwork) => (net.record(ALICE.did, GALLERY, 'self')?.value as { pages: string[] }).pages.map((u) => u.split('/').pop());

async function liveAt(page: Page, index: number) {
	const stage = page.getByTestId('stage');
	await expect(stage).toHaveAttribute('data-index', String(index));
	await expect(page.locator(`[data-testid="slot"][data-key="${HOME}-e${index}"]`)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

/** A mouse drag from the middle of `from` to just inside the far edge of `to`. */
async function mouseDrag(page: Page, from: Locator, to: Locator, axis: 'x' | 'y') {
	const a = (await from.boundingBox())!;
	const b = (await to.boundingBox())!;
	const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
	const end = axis === 'x' ? { x: b.x + b.width - 3, y: start.y } : { x: start.x, y: b.y + b.height - 3 };
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x + (axis === 'x' ? 8 : 0), start.y + (axis === 'y' ? 8 : 0), { steps: 2 });
	await page.mouse.move(end.x, end.y, { steps: 12 });
	await page.mouse.up();
}

async function touchHold(page: Page, target: Locator, ms: number, to?: Locator) {
	const a = (await target.boundingBox())!;
	const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
	await page.waitForTimeout(ms);
	if (to) {
		const b = (await to.boundingBox())!;
		const end = { x: b.x + b.width - 3, y: start.y };
		for (let i = 1; i <= 12; i++) {
			const p = { x: start.x + ((end.x - start.x) * i) / 12, y: start.y };
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
		}
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('drag tab reorders tiles and Counter keeps its count', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN, WIDE] }]);
	await liveAt(page, 0);
	const counter = await tileFrame(page, '#inc');
	await counter.locator('#inc').click();
	await expect(counter.locator('#count')).toHaveText('1');
	const frame = await page.locator(`.frame-wrap[data-key="${HOME}-e0"] iframe`).elementHandle();

	await mouseDrag(page, tab(page, 'Counter'), tab(page, 'Wide Banner'), 'x');
	await expect(tabNames(page)).toHaveText(['Plain', 'Wide Banner', 'Counter']);
	await expect.poll(() => pageTiles(net, HOME).map((t) => t.id)).toEqual([`${HOME}-e1`, `${HOME}-e2`, `${HOME}-e0`]);
	await expect(tab(page, 'Counter')).toHaveAttribute('aria-selected', 'true');
	// The same frame, still running, still counting.
	await expect(counter.locator('#count')).toHaveText('1');
	const now = await page.locator(`.frame-wrap[data-key="${HOME}-e0"] iframe`).elementHandle();
	expect(await now!.evaluate((el, was) => el === was, frame)).toBe(true);
	await expect(page.getByTestId('announcer')).toContainText('Moved Counter to position 3');
});

test('rename tile shows label in tab but record unchanged', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] }]);
	const before = structuredClone(net.record(BOB.did, 'ing.dasl.masl', COUNTER.rkey));
	await tab(page, 'Counter').dblclick();
	const field = page.getByRole('textbox', { name: 'Tile name' });
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('Counter');
	await field.fill('Clicker');
	await field.press('Enter');
	await expect(tab(page, 'Clicker')).toBeVisible();
	await expect(tab(page, 'Clicker')).toBeFocused();
	await expect.poll(() => pageTiles(net, HOME)[0].label).toBe('Clicker');
	expect(net.record(BOB.did, 'ing.dasl.masl', COUNTER.rkey)).toEqual(before);

	// Reset name brings the tile's own name back.
	await tab(page, 'Clicker').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Reset name' }).click();
	await expect(tab(page, 'Counter')).toBeVisible();
	await expect.poll(() => pageTiles(net, HOME)[0].label).toBeUndefined();
});

test('tile menu offers Rename, Emoji, moves, Move to page…, Remove from page; emoji shows in the tab', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [
		{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] },
		{ rkey: GAMES, name: 'Games', tiles: [] }
	]);
	await tab(page, 'Counter').click({ button: 'right' });
	const menu = page.getByRole('menu', { name: 'Counter tile' });
	await expect(menu.getByRole('menuitem')).toHaveText(['Rename', 'Emoji', /Move left\s*Already first/, 'Move right', 'Move to page…', 'Remove from page']);
	await menu.getByRole('menuitem', { name: 'Emoji' }).click();
	const picker = page.getByRole('dialog', { name: 'Choose an emoji for Counter' });
	await picker.getByRole('searchbox', { name: 'Search emoji' }).fill('abacus');
	await picker.getByRole('gridcell', { name: 'abacus' }).click();
	await expect(tab(page, 'Counter')).toContainText('🧮');
	await expect.poll(() => pageTiles(net, HOME)[0].emoji).toBe('🧮');
});

test('move to page disables pages that already have it', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [
		{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] },
		{ rkey: GAMES, name: 'Games', tiles: [COUNTER] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await tab(page, 'Counter').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Move to page…' }).click();
	const moveCounter = page.getByRole('menu', { name: 'Move Counter to' });
	await expect(moveCounter.getByRole('menuitem', { name: /^Games/ })).toHaveAttribute('aria-disabled', 'true');
	await expect(moveCounter.getByRole('menuitem', { name: /^Games/ })).toContainText('Already there');
	await expect(moveCounter.getByRole('menuitem', { name: 'Work' })).not.toHaveAttribute('aria-disabled', 'true');
	await expect(moveCounter.getByRole('menuitem', { name: /^Home/ })).toHaveCount(0);
	// A disabled page does nothing.
	await moveCounter.getByRole('menuitem', { name: /^Games/ }).click({ force: true });
	await expect(moveCounter).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(moveCounter).toBeHidden();
	await expect(tab(page, 'Counter')).toBeFocused();

	await tab(page, 'Plain').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Move to page…' }).click();
	await page.getByRole('menu', { name: 'Move Plain to' }).getByRole('menuitem', { name: /^Games/ }).click();
	await expect(tab(page, 'Plain')).toHaveCount(0);
	await expect(page.getByTestId('announcer')).toContainText('Moved Plain to Games');
	await expect.poll(() => pageTiles(net, HOME).map((t) => t.uri)).toEqual([tileUri(BOB, COUNTER)]);
	await expect.poll(() => pageTiles(net, GAMES).map((t) => t.uri)).toEqual([tileUri(BOB, COUNTER), tileUri(BOB, PLAIN)]);
});

test('remove tile confirms', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] }]);
	await tab(page, 'Plain').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Remove from page' }).click();
	const dialog = page.getByRole('dialog', { name: 'Remove ‘Plain’ from Home?' });
	await expect(dialog).toContainText('The tile stays published by its author.');
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(tab(page, 'Plain')).toBeVisible();

	await tab(page, 'Plain').click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Remove from page' }).click();
	await dialog.getByRole('button', { name: 'Remove' }).click();
	await expect(tab(page, 'Plain')).toHaveCount(0);
	await expect.poll(() => pageTiles(net, HOME).length).toBe(1);
	expect(net.record(BOB.did, 'ing.dasl.masl', PLAIN.rkey)).toBeDefined();
});

test('the tile menu opens from the keyboard on a tab', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] }]);
	await tab(page, 'Counter').focus();
	await page.keyboard.press('Shift+F10');
	await expect(page.getByRole('menu', { name: 'Counter tile' }).getByRole('menuitem', { name: 'Rename' })).toBeFocused();
	await page.keyboard.press('Enter');
	const field = page.getByRole('textbox', { name: 'Tile name' });
	await expect(field).toBeFocused();
	await field.press('Escape');
	await expect(tab(page, 'Counter')).toBeFocused();
});

test('drag a page in the rail reorders pages', async ({ page, net }, info) => {
	desktopOnly(info.project.name);
	await open(page, net, [
		{ rkey: HOME, name: 'Home', tiles: [PLAIN] },
		{ rkey: GAMES, name: 'Games', tiles: [] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await mouseDrag(page, pageButton(page, 'Home'), pageButton(page, 'Work'), 'y');
	await expect.poll(() => galleryOrder(net)).toEqual([GAMES, WORK, HOME]);
	await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: /^(Home|Games|Work)$/ })).toHaveText(['G', 'W', 'H']);
	// Dragging didn't also select the page.
	await expect(pageButton(page, 'Games')).not.toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('announcer')).toContainText('Moved page Home to position 3');
});

test('on a phone, hold then drag reorders pages in the bottom bar', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'touch');
	await open(page, net, [
		{ rkey: HOME, name: 'Home', tiles: [PLAIN] },
		{ rkey: GAMES, name: 'Games', tiles: [] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await touchHold(page, pageButton(page, 'Home'), 600, pageButton(page, 'Work'));
	await expect.poll(() => galleryOrder(net)).toEqual([GAMES, WORK, HOME]);
	await expect(page.getByRole('menu')).toHaveCount(0);
});

test('on a phone, holding the tile name opens its menu', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'touch');
	await open(page, net, [{ rkey: HOME, name: 'Home', tiles: [COUNTER, PLAIN] }]);
	await expect(page.getByTestId('dots-name')).toHaveText('Counter');
	await touchHold(page, page.getByTestId('dots-name'), 700);
	const menu = page.getByRole('menu', { name: 'Counter tile' });
	await expect(menu).toBeVisible();
	await menu.getByRole('menuitem', { name: 'Rename' }).click();
	const field = page.getByRole('textbox', { name: 'Tile name' });
	await field.fill('Clicker');
	await field.press('Enter');
	await expect(page.getByTestId('dots-name')).toHaveText('Clicker');
	await expect.poll(() => pageTiles(net, HOME)[0].label).toBe('Clicker');
	// The hold didn't swipe to another tile.
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '0');
});
