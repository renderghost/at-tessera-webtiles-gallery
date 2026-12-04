import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, LINKER, PLAIN, WIDE, publishTile, seedGallery, tileFrame, tileUri, type FixtureTile } from './support/tiles';

const HOME = '3home00000001';

async function openGallery(page: Page, net: MockAtNetwork, tiles: FixtureTile[], extra: string[] = []) {
	const uris: string[] = [];
	for (const t of tiles) uris.push(await publishTile(net, BOB, t));
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [...uris, ...extra] }]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

const stage = (page: Page) => page.getByTestId('stage');
const slot = (page: Page, key: string) => page.locator(`[data-testid="slot"][data-key="${key}"]`);
const key = (i: number) => `${HOME}-e${i}`;

async function arriveAt(page: Page, index: number) {
	await expect(stage(page)).toHaveAttribute('data-index', String(index));
	await expect(stage(page)).toHaveAttribute('data-settled', 'true');
}

async function liveAt(page: Page, index: number) {
	await arriveAt(page, index);
	await expect(slot(page, key(index))).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

/** Takes the keyboard back from a tile, as a click outside it does. */
async function focusTessera(page: Page) {
	await page.getByRole('banner').click({ position: { x: 4, y: 4 } });
}

test('centre tile runs', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, WIDE, LINKER]);
	await liveAt(page, 0);
	const counter = await tileFrame(page, '#inc');
	await counter.locator('#inc').click();
	await expect(counter.locator('#count')).toHaveText('1');
});

test('→ moves to next tile and neighbour is 90%', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, PLAIN, LINKER]);
	await liveAt(page, 0);
	const before = (await slot(page, key(0)).boundingBox())!;
	await page.keyboard.press('ArrowRight');
	await arriveAt(page, 1);
	const neighbour = (await slot(page, key(0)).boundingBox())!;
	const current = (await slot(page, key(1)).boundingBox())!;
	expect(Math.abs(neighbour.height - before.height * 0.9)).toBeLessThan(2);
	expect(Math.abs(current.height - before.height)).toBeLessThan(2);
	expect(Math.abs(current.y + current.height / 2 - (neighbour.y + neighbour.height / 2))).toBeLessThan(2);
});

test('a wide tile keeps its own shape inside the safe zone', async ({ page, net }) => {
	await openGallery(page, net, [WIDE, PLAIN]);
	await liveAt(page, 0);
	const box = (await slot(page, key(0)).boundingBox())!;
	expect(box.width / box.height).toBeCloseTo(4, 1);
	const view = page.viewportSize()!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(view.width);
});

test('Counter keeps its state after visiting two other tiles and returning', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, PLAIN, LINKER]);
	await liveAt(page, 0);
	const counter = await tileFrame(page, '#inc');
	await counter.locator('#inc').click();
	await expect(counter.locator('#count')).toHaveText('1');
	await focusTessera(page);
	await page.keyboard.press('ArrowRight');
	await liveAt(page, 1);
	await page.keyboard.press('ArrowRight');
	await liveAt(page, 2);
	await page.keyboard.press('Home');
	await liveAt(page, 0);
	const again = await tileFrame(page, '#inc');
	await expect(again.locator('#count')).toHaveText('1');
});

test('visiting a 4th tile evicts the least recent', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, PLAIN, LINKER, WIDE]);
	await liveAt(page, 0);
	const counter = await tileFrame(page, '#inc');
	await counter.locator('#inc').click();
	await expect(counter.locator('#count')).toHaveText('1');
	await focusTessera(page);
	for (const i of [1, 2, 3]) {
		await page.keyboard.press('ArrowRight');
		await liveAt(page, i);
	}
	await expect(page.locator('.frame-wrap')).toHaveCount(3);
	await page.keyboard.press('Home');
	await liveAt(page, 0);
	const fresh = await tileFrame(page, '#inc');
	await expect(fresh.locator('#count')).toHaveText('0');
	await expect(page.locator('.frame-wrap')).toHaveCount(3);
});

test('link request shows the address sheet', async ({ page, net }) => {
	await openGallery(page, net, [LINKER, PLAIN]);
	await liveAt(page, 0);
	const linker = await tileFrame(page, '#out');
	await linker.locator('#out').click();
	const heading = page.getByRole('heading', { name: 'This tile wants to open a link' });
	await expect(heading).toBeVisible();
	await expect(page.getByTestId('link-url')).toHaveText('https://example.com/page?x=1');
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(heading).toBeHidden();
});

test("deleted tile record shows 'no longer available' with Remove", async ({ page, net }) => {
	await openGallery(page, net, [PLAIN], [tileUri(BOB, { rkey: '3gone00000001' })]);
	await page.keyboard.press('ArrowRight');
	await arriveAt(page, 1);
	const gone = slot(page, key(1));
	await expect(gone.getByText('This tile is no longer available.')).toBeVisible();
	await gone.getByRole('button', { name: 'Remove' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('from Home?');
	await dialog.getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByTestId('slot')).toHaveCount(1);
	await expect
		.poll(() => (net.record(ALICE.did, 'host.renderg.tessera.page', HOME)?.value as { tiles: unknown[] }).tiles.length)
		.toBe(1);
});

test('swipe on gutter changes tile', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'touch swipe is the phone gesture');
	await openGallery(page, net, [COUNTER, PLAIN]);
	await arriveAt(page, 0);
	const view = page.viewportSize()!;
	const box = (await stage(page).boundingBox())!;
	const y = box.y + box.height - 4; // the padding under the tile
	const cdp = await page.context().newCDPSession(page);
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
		cdp.send('Input.dispatchTouchEvent', {
			type,
			touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }]
		});
	// A deliberate swipe (160 px over 200 ms), not a flick: it moves one tile.
	await touch('touchStart', view.width - 30);
	for (let i = 1; i <= 8; i++) {
		await page.waitForTimeout(25);
		await touch('touchMove', view.width - 30 - i * 20);
	}
	await touch('touchEnd', 0);
	await arriveAt(page, 1);
});
