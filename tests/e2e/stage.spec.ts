import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { stageZoom } from '../../src/lib/tiles/sizing';
import { COUNTER, GRANTED, LINKER, PLAIN, SMALL, TALL, WIDE, publishTile, seedGallery, tileFrame, tileUri, type FixtureTile } from './support/tiles';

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
const frameOf = (page: Page, k: string) => page.locator(`.frame-wrap[data-key="${k}"] iframe`);
const windowOf = (page: Page, k: string) => page.locator(`.frame-wrap[data-key="${k}"] .frame-view`);
/** The stage zoom (§6.1) for a space this tall: the app's own rule, so the checks follow it. */
const zoomFor = (height: number) => stageZoom({ width: 1, height });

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

/** The sizing checks (§6.1), run on the default screens and again where the zoom is above 1. */
function sizingTests(tall: boolean) {
	// On a tall screen the stage is over 800 px tall: where a zoom above 1 would apply.
	const atZoom = async (page: Page, height: number) => {
		if (tall) expect(height).toBeGreaterThan(800);
	};
	test('a wide tile keeps its own shape, in a full-height space', async ({ page, net }) => {
		await openGallery(page, net, [WIDE, PLAIN]);
		await liveAt(page, 0);
		const space = (await slot(page, key(0)).boundingBox())!;
		await atZoom(page, space.height);
		const frame = (await frameOf(page, key(0)).boundingBox())!;
		expect(frame.width / frame.height).toBeCloseTo(4, 1);
		expect(Math.abs(frame.width - space.width)).toBeLessThan(2);
		const view = page.viewportSize()!;
		expect(space.x).toBeGreaterThanOrEqual(0);
		expect(space.x + space.width).toBeLessThanOrEqual(view.width);
		await focusTessera(page);
		await page.keyboard.press('ArrowRight');
		await arriveAt(page, 1);
		const next = (await slot(page, key(1)).boundingBox())!;
		expect(Math.abs(next.height - space.height)).toBeLessThan(2);
	});

	test('a small fixed tile is drawn at the stage’s zoom, centred in a full-height space', async ({ page, net }) => {
		await openGallery(page, net, [SMALL, PLAIN]);
		await liveAt(page, 0);
		const space = (await slot(page, key(0)).boundingBox())!;
		await atZoom(page, space.height);
		const frame = (await frameOf(page, key(0)).boundingBox())!;
		const scale = frame.width / 560;
		expect(frame.height / 400).toBeCloseTo(scale, 2);
		expect(scale).toBeLessThanOrEqual(zoomFor(space.height) + 0.01);
		if (page.viewportSize()!.width >= 1000) expect(scale).toBeCloseTo(zoomFor(space.height), 2);
		expect(Math.abs(frame.width - space.width)).toBeLessThan(2);
		expect(Math.abs(frame.y + frame.height / 2 - (space.y + space.height / 2))).toBeLessThan(2);
		expect(space.height - frame.height).toBeGreaterThan(20);

		// The bands are the tile's: a drag across them moves nothing.
		const bandY = space.y + (frame.y - space.y) / 2;
		await page.mouse.move(space.x + space.width / 2, bandY);
		await page.mouse.down();
		await page.mouse.move(space.x + space.width / 2 - 300, bandY, { steps: 12 });
		await page.mouse.up();
		await arriveAt(page, 0);

		await focusTessera(page);
		await page.keyboard.press('ArrowRight');
		await arriveAt(page, 1);
		const next = (await slot(page, key(1)).boundingBox())!;
		expect(Math.abs(next.height - space.height)).toBeLessThan(2);
	});

	test('a tall fixed tile scrolls inside its space, and scrolling it changes neither tile nor page', async ({ page, net }) => {
		await openGallery(page, net, [TALL, PLAIN]);
		await liveAt(page, 0);
		const space = (await slot(page, key(0)).boundingBox())!;
		await atZoom(page, space.height);
		const frame = (await frameOf(page, key(0)).boundingBox())!;
		if (page.viewportSize()!.width >= 1000) expect(frame.width / 400).toBeCloseTo(zoomFor(space.height), 2);
		expect(frame.height).toBeGreaterThan(space.height + 10);
		const view = windowOf(page, key(0));
		expect(await view.evaluate((v) => v.scrollHeight > v.clientHeight + 1)).toBe(true);
		// A tile drawn smaller than its own size (wider than a phone) is measured by the loader as drawn, so it is
		// guarded for a moment after it settles (up to 4 s on a touch screen), and the guard takes no scroll.
		await expect(page.locator('.tile-shield')).toHaveCount(0, { timeout: 6_000 });
		await page.mouse.move(space.x + space.width / 2, space.y + space.height / 2);
		await page.mouse.wheel(0, 400);
		await expect.poll(() => view.evaluate((v) => v.scrollTop)).toBeGreaterThan(0);
		await arriveAt(page, 0);
	});
}

sizingTests(false);

/** A screen tall enough that the stage zoom is above 1 (H > 800). */
const TALL_SCREEN = { width: 1440, height: 1300 };

test.describe('on a tall screen', () => {
	test.use({ viewport: TALL_SCREEN });

	sizingTests(true);

	test('a tile takes its first clicks as soon as it starts', async ({ page, net }) => {
		await openGallery(page, net, [COUNTER, PLAIN]);
		await liveAt(page, 0);
		const frame = await tileFrame(page, '#inc');
		// Forced: a click the page's guard takes must count as lost, not be waited out.
		for (let i = 0; i < 3; i++) await frame.locator('#inc').click({ force: true });
		await expect(frame.locator('#count')).toHaveText('3');
		await expect(page.locator('.tile-shield')).toHaveCount(0);
	});

	test('a tile is told its own size, not its size on screen', async ({ page, net }) => {
		await openGallery(page, net, [GRANTED, PLAIN]);
		await liveAt(page, 0);
		const frame = await tileFrame(page, '#granted');
		await expect
			.poll(async () => [await frame.locator('#granted').textContent(), await frame.locator('body').evaluate(() => `${innerWidth}x${innerHeight}`)])
			.toEqual(await frame.locator('body').evaluate(() => [`${innerWidth}x${innerHeight}`, `${innerWidth}x${innerHeight}`]));
	});
});

test('a tall tile keeps its scroll position when you go to another page and back', async ({ page, net }) => {
	const tall = await publishTile(net, BOB, TALL);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [tall] },
		{ rkey: '3games0000001', name: 'Games', tiles: [plain] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await liveAt(page, 0);
	const view = windowOf(page, key(0));
	await view.evaluate((v) => (v.scrollTop = 200));
	await focusTessera(page);
	await page.keyboard.press('ArrowDown');
	await expect(stage(page)).toHaveAttribute('aria-label', 'Games tiles');
	await page.keyboard.press('ArrowUp');
	await expect(stage(page)).toHaveAttribute('aria-label', 'Home tiles');
	await liveAt(page, 0);
	await expect.poll(() => view.evaluate((v) => v.scrollTop)).toBe(200);
});

test('a drag up a tile’s band changes neither tile nor page', async ({ page, net }) => {
	const small = await publishTile(net, BOB, SMALL);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [small, plain] },
		{ rkey: '3games0000001', name: 'Games', tiles: [plain] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await liveAt(page, 0);
	const space = (await slot(page, key(0)).boundingBox())!;
	const frame = (await frameOf(page, key(0)).boundingBox())!;
	// Up asks for the next page (Games), from the band below the tile.
	const x = space.x + space.width / 2;
	const bottom = space.y + space.height - 8;
	await page.mouse.move(x, bottom);
	await page.mouse.down();
	await page.mouse.move(x, bottom - Math.min(200, space.y + space.height - (frame.y + frame.height) - 16), { steps: 12 });
	await page.mouse.up();
	await arriveAt(page, 0);
	await expect(stage(page)).toHaveAttribute('aria-label', 'Home tiles');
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

test('a link asks first: address shown, Dismiss focused, a hasty press opens nothing', async ({ page, net }) => {
	await openGallery(page, net, [LINKER, PLAIN]);
	await liveAt(page, 0);
	const opened: string[] = [];
	page.context().on('page', (p) => opened.push(p.url()));
	const linker = await tileFrame(page, '#out');
	await linker.locator('#out').click();
	const prompt = page.getByRole('dialog', { name: 'This tile wants to open a page on example.com' });
	await expect(prompt).toBeVisible();
	await expect(prompt.locator('.tile-link-url')).toHaveText('https://example.com/page?x=1');
	await expect(prompt.getByRole('button', { name: 'Dismiss' })).toBeFocused();
	// A key already on its way lands on Dismiss.
	await page.keyboard.press('Enter');
	await expect(prompt).toBeHidden();
	// The tile asking again at once gets nothing.
	await linker.locator('#out').click();
	await page.waitForTimeout(400);
	await expect(prompt).toBeHidden();
	expect(opened).toEqual([]);
});

test('a link opens after a deliberate press, and its address can be copied', async ({ page, net }) => {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await openGallery(page, net, [LINKER, PLAIN]);
	await liveAt(page, 0);
	const linker = await tileFrame(page, '#out');
	await linker.locator('#out').click();
	const prompt = page.getByRole('dialog', { name: 'This tile wants to open a page on example.com' });
	await expect(prompt).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(prompt.getByRole('button', { name: 'Copy' })).toBeFocused();
	await page.waitForTimeout(900);
	await page.keyboard.press('Enter');
	await expect(prompt.getByRole('button', { name: 'Copied' })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://example.com/page?x=1');
	await page.keyboard.press('Tab');
	await expect(prompt.getByRole('link', { name: 'Open example.com' })).toBeFocused();
	await page.waitForTimeout(900);
	const popup = page.context().waitForEvent('page');
	await page.keyboard.press('Enter');
	await popup;
	await expect(prompt).toBeHidden();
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
