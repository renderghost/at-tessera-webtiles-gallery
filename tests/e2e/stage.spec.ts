import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, GRANTED, LINKER, PLAIN, SMALL, TALL, TINY, WIDE, publishTile, seedGallery, serveDirectory, tileFrame, tileUri, type FixtureTile } from './support/tiles';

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
const wrapOf = (page: Page, k: string) => page.locator(`.frame-wrap[data-key="${k}"]`);
const windowOf = (page: Page, k: string) => page.locator(`.frame-wrap[data-key="${k}"] .frame-view`);
/** The bar along the top of every card (issue #7). */
const BAR = 44;

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}
/** The card under its bar: where the tile's window is. */
const under = (card: Box): Box => ({ x: card.x, y: card.y + BAR, width: card.width, height: card.height - BAR });
/** Within a pixel or two: layout is sub-pixel. */
const near = (a: number, b: number, what = '') => expect(Math.abs(a - b), `${what} ${a} vs ${b}`).toBeLessThan(2);
const sameBox = (a: Box, b: Box) => {
	near(a.x, b.x, 'x');
	near(a.y, b.y, 'y');
	near(a.width, b.width, 'width');
	near(a.height, b.height, 'height');
};
const box = async (l: { boundingBox(): Promise<Box | null> }) => (await l.boundingBox())!;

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

test('every card is as tall as the stage, on one line; its width follows its tile; neighbours are dimmed', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, WIDE, SMALL, TALL]);
	await liveAt(page, 0);
	const card = await box(slot(page, key(0)));
	const area = await box(stage(page));
	// A tile that declares no size takes all the room between the peeks, centred.
	expect(card.x).toBeGreaterThan(area.x);
	near(card.x - area.x, area.x + area.width - (card.x + card.width), 'peeks');
	// Snapped to its width: the stage's when it is wider (Wide Banner, and Small Fixed on a phone).
	const widths = [card.width, card.width, Math.min(560, card.width), Math.min(400, card.width)];
	for (const i of [1, 2, 3]) {
		await focusTessera(page);
		await page.keyboard.press('ArrowRight');
		await liveAt(page, i);
		const now = await box(slot(page, key(i)));
		near(now.width, widths[i], `card ${i} width`);
		near(now.height, card.height, 'height');
		near(now.y, card.y, 'top');
		near(now.x + now.width / 2, card.x + card.width / 2, 'centred');
		// The one before sits a gap away.
		const before = await box(slot(page, key(i - 1)));
		near(now.x - (before.x + before.width), area.width <= 640 ? 12 : 24, 'gap');
		await expect(wrapOf(page, key(i))).toHaveCSS('opacity', '1');
		await expect(wrapOf(page, key(i - 1))).toHaveCSS('opacity', '0.72');
	}
});

test.describe('beside narrow cards', () => {
	test.use({ viewport: { width: 1800, height: 900 } });

	test('every card any of which is on the stage is drawn, however far along; one well off it is not', async ({ page, net }, info) => {
		test.skip(info.project.name !== 'desktop', 'room for several cards');
		const tiles = Array.from({ length: 10 }, (_, i) => ({ ...TINY, rkey: `3tinycopy000${i}` }));
		// Listed, so every card knows its tile's size before the tile starts.
		serveDirectory(net, tiles.map((tile) => ({ actor: BOB, tile })));
		await openGallery(page, net, tiles);
		await arriveAt(page, 0);
		const area = await box(stage(page));
		const third = await box(slot(page, key(3)));
		expect(third.x).toBeLessThan(area.x + area.width);
		// Cards are drawn up to half a stage beyond its edge, ready to slide in; the tenth is further.
		await expect(slot(page, key(9))).toHaveCount(0);
	});
});

/** Fill, the default (issues #5, #7): every tile is offered its card under the bar and runs at 1×. */
function fillTests() {
	for (const tile of [WIDE, SMALL, TALL, PLAIN]) {
		test(`${tile.name} fills its card under the bar`, async ({ page, net }) => {
			await openGallery(page, net, [tile, COUNTER]);
			await liveAt(page, 0);
			const card = await box(slot(page, key(0)));
			sameBox(await box(frameOf(page, key(0))), under(card));
			// Nothing to scroll in the card, and no guard: the tile runs at the size it was told.
			const window = windowOf(page, key(0));
			expect(await window.evaluate((v) => v.scrollHeight <= v.clientHeight + 1 && v.scrollWidth <= v.clientWidth + 1)).toBe(true);
			await expect(page.locator('.tile-shield')).toHaveCount(0);
		});
	}

	test('a tile is told the size of its card under the bar', async ({ page, net }) => {
		await openGallery(page, net, [GRANTED, PLAIN]);
		await liveAt(page, 0);
		const card = await box(slot(page, key(0)));
		const frame = await tileFrame(page, '#granted');
		await expect.poll(() => frame.locator('#granted').textContent()).toBe(await frame.locator('body').evaluate(() => `${innerWidth}x${innerHeight}`));
		const [w, h] = await frame.locator('body').evaluate(() => [innerWidth, innerHeight]);
		near(w, card.width, 'told width');
		near(h, card.height - BAR, 'told height');
	});
}

fillTests();

/** A screen taller than any the old zoom rule was tuned for: the card simply grows. */
const TALL_SCREEN = { width: 1440, height: 1300 };

test.describe('on a tall screen', () => {
	test.use({ viewport: TALL_SCREEN });

	fillTests();

	test('a tile takes its first clicks as soon as it starts', async ({ page, net }) => {
		await openGallery(page, net, [COUNTER, PLAIN]);
		await liveAt(page, 0);
		const frame = await tileFrame(page, '#inc');
		// Forced: a click the page's guard takes must count as lost, not be waited out.
		for (let i = 0; i < 3; i++) await frame.locator('#inc').click({ force: true });
		await expect(frame.locator('#count')).toHaveText('3');
		await expect(page.locator('.tile-shield')).toHaveCount(0);
	});
});

test('behind a tile with no colour the stage is the page’s own; behind one with a colour, a tint of it', async ({ page, net }) => {
	await openGallery(page, net, [PLAIN, SMALL]);
	await liveAt(page, 0);
	const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	await expect(stage(page)).toHaveCSS('background-color', paper);
	await focusTessera(page);
	await page.keyboard.press('ArrowRight');
	await liveAt(page, 1);
	await expect(stage(page)).not.toHaveCSS('background-color', paper);
});

test('a loading tile shows its colour, its name in the bar and a spinner on the card', async ({ page, net }) => {
	await openGallery(page, net, [SMALL, PLAIN]);
	const card = slot(page, key(0)).locator('.card');
	await expect(card).toHaveAttribute('data-fill', 'colour');
	await expect(card).toHaveCSS('background-color', 'rgb(29, 26, 22)');
	await expect(card.getByTestId('card-bar')).toContainText('Small Fixed');
	await expect(card.getByRole('img', { name: 'Starting Small Fixed' })).toBeVisible();
	await liveAt(page, 0);
	await expect(card.locator('.loading')).toHaveCount(0);
});

/** Opens a gallery whose first tile the owner has set to Actual size. */
async function openActual(page: Page, net: MockAtNetwork, tile: FixtureTile) {
	const uris = [await publishTile(net, BOB, tile), await publishTile(net, BOB, PLAIN)];
	const games = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: uris, views: { 0: 'actual' } },
		{ rkey: '3games0000001', name: 'Games', tiles: [games] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await liveAt(page, 0);
}

test.describe('Actual size', () => {
	test('a small tile shows at its own size, centred on its colour', async ({ page, net }) => {
		await openActual(page, net, SMALL);
		const card = await box(slot(page, key(0)));
		const frame = await box(frameOf(page, key(0)));
		near(frame.width, 560, 'width');
		near(frame.height, 400, 'height');
		const window = windowOf(page, key(0));
		if (card.width >= 560) near(card.width, 560, 'snapped');
		// Narrower than the tile (a phone): the card scrolls across instead.
		else expect(await window.evaluate((v) => v.scrollWidth > v.clientWidth + 1)).toBe(true);
		const tile = under(card);
		near(frame.y + frame.height / 2, tile.y + tile.height / 2, 'centre y');
		await expect(slot(page, key(0)).locator('.card')).toHaveCSS('background-color', 'rgb(29, 26, 22)');
	});

	test('a tall tile scrolls in its card, and scrolling it changes neither tile nor page', async ({ page, net }) => {
		await openActual(page, net, TALL);
		const card = await box(slot(page, key(0)));
		const frame = await box(frameOf(page, key(0)));
		near(frame.height, 1336, 'height');
		near(frame.y, card.y + BAR, 'top, under the bar');
		const window = windowOf(page, key(0));
		expect(await window.evaluate((v) => v.scrollHeight > v.clientHeight + 1)).toBe(true);
		await expect(page.locator('.tile-shield')).toHaveCount(0);
		await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
		await page.mouse.wheel(0, 400);
		await expect.poll(() => window.evaluate((v) => v.scrollTop)).toBeGreaterThan(0);
		await arriveAt(page, 0);
		await expect(stage(page)).toHaveAttribute('aria-label', 'Home tiles');
	});

	test('it keeps its scroll position when you go to another page and back', async ({ page, net }) => {
		await openActual(page, net, TALL);
		const window = windowOf(page, key(0));
		await window.evaluate((v) => (v.scrollTop = 200));
		await focusTessera(page);
		await page.keyboard.press('ArrowDown');
		await expect(stage(page)).toHaveAttribute('aria-label', 'Games tiles');
		await page.keyboard.press('ArrowUp');
		await expect(stage(page)).toHaveAttribute('aria-label', 'Home tiles');
		await liveAt(page, 0);
		await expect.poll(() => window.evaluate((v) => v.scrollTop)).toBe(200);
	});

	test('a drag across the fill around the tile is the tile’s: it changes neither tile nor page', async ({ page, net }) => {
		await openActual(page, net, TINY);
		const card = await box(slot(page, key(0)));
		const frame = await box(frameOf(page, key(0)));
		const x = card.x + card.width / 2;
		const below = card.y + card.height - 8;
		expect(below).toBeGreaterThan(frame.y + frame.height + 4);
		// Up asks for the next page (Games); left for the next tile.
		await page.mouse.move(x, below);
		await page.mouse.down();
		await page.mouse.move(x - 200, below - Math.min(200, below - (frame.y + frame.height) - 4), { steps: 12 });
		await page.mouse.up();
		await arriveAt(page, 0);
		await expect(stage(page)).toHaveAttribute('aria-label', 'Home tiles');
	});

	test('a sideways swipe over the card scrolls the card, not the stage', async ({ page, net }, info) => {
		test.skip(info.project.name !== 'desktop', 'a trackpad’s two-finger swipe');
		await openActual(page, net, WIDE);
		const card = await box(slot(page, key(0)));
		const frame = await box(frameOf(page, key(0)));
		const window = windowOf(page, key(0));
		// Over the fill above the tile: inside the card under its bar, outside the tile's own frame.
		await page.mouse.move(card.x + card.width / 2, (card.y + BAR + frame.y) / 2);
		await page.mouse.wheel(300, 0);
		await expect.poll(() => window.evaluate((v) => v.scrollLeft)).toBeGreaterThan(0);
		await page.waitForTimeout(400);
		await arriveAt(page, 0);
	});

	test('a tile that declares no size fills the card', async ({ page, net }) => {
		await openActual(page, net, PLAIN);
		sameBox(await box(frameOf(page, key(0))), under(await box(slot(page, key(0)))));
	});
});

test('a drag that starts on a peek moves between tiles; one inside the tile does not', async ({ page, net }) => {
	await openGallery(page, net, [COUNTER, PLAIN, LINKER]);
	await liveAt(page, 0);
	const card = await box(slot(page, key(0)));
	const y = card.y + card.height / 2;
	const drag = async (from: number) => {
		await page.mouse.move(from, y);
		await page.mouse.down();
		await page.mouse.move(from - 240, y, { steps: 12 });
		await page.mouse.up();
	};
	await drag(card.x + card.width / 2);
	await arriveAt(page, 0);
	const view = page.viewportSize()!;
	await drag(view.width - (view.width - card.x - card.width) / 3);
	await arriveAt(page, 1);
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
