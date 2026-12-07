/**
 * Each card's width and height (issue #7). A tile that declares a size snaps its card to its width and fills the
 * card's height; the owner can widen the card to the stage or show the tile at its actual size. A tile that
 * declares none fills the stage's width, or takes a landscape or portrait card. The owner chooses from the card's
 * bar, or from ⋯ (always on a phone); the choice is saved with the page. Visitors see the bar's name only.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockActor, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { PLAIN, SMALL, TINY, type FixtureTile, publishTile, seedGallery, serveDirectory } from './support/tiles';

const HOME = '3home00000001';
const PAGE = 'host.renderg.tessera.page';
const BAR = 44;
const key = (i: number) => `${HOME}-e${i}`;
const stage = (page: Page) => page.getByTestId('stage');
const slot = (page: Page, i: number) => page.locator(`[data-testid="slot"][data-key="${key(i)}"]`);
const bar = (page: Page, i: number) => slot(page, i).getByTestId('card-bar');
const button = (page: Page, i: number, name: string) => bar(page, i).getByRole('button', { name, exact: true });
const frameOf = (page: Page, i: number) => page.locator(`.frame-wrap[data-key="${key(i)}"] iframe`);
const looks = (net: MockAtNetwork, owner: MockActor) =>
	(net.record(owner.did, PAGE, HOME)?.value as { tiles: { view?: string; cardWidth?: string }[] }).tiles.map((t) => ({
		...(t.view ? { view: t.view } : {}),
		...(t.cardWidth ? { cardWidth: t.cardWidth } : {})
	}));
const box = async (l: { boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> }) => (await l.boundingBox())!;
const near = (a: number, b: number, what = '') => expect(Math.abs(a - b), `${what} ${a} vs ${b}`).toBeLessThan(2);
const widthOf = async (page: Page, i: number) => (await box(slot(page, i))).width;

async function seed(net: MockAtNetwork, owner: MockActor, tiles: FixtureTile[] = [SMALL, PLAIN]) {
	const uris = [];
	for (const t of tiles) uris.push(await publishTile(net, BOB, t));
	seedGallery(net, owner, [{ rkey: HOME, name: 'Home', tiles: uris }]);
}

async function liveAt(page: Page, index: number) {
	await expect(stage(page)).toHaveAttribute('data-index', String(index));
	await expect(stage(page)).toHaveAttribute('data-settled', 'true');
	await expect(slot(page, index)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

async function openOwn(page: Page, net: MockAtNetwork, tiles?: FixtureTile[]) {
	await seed(net, ALICE, tiles);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await liveAt(page, 0);
}

async function next(page: Page) {
	await page.getByRole('banner').click({ position: { x: 4, y: 4 } });
	await page.keyboard.press('ArrowRight');
}

test.describe('on a laptop', () => {
	test.skip(({ isMobile }) => isMobile, 'the switches sit in the bar on larger screens');

	test('a tile that declares a size snaps its card to its width; widened, it stays widened', async ({ page, net }) => {
		await openOwn(page, net);
		const full = await widthOf(page, 1);
		const card = await box(slot(page, 0));
		near(card.width, 560, 'snapped');
		const frame = await box(frameOf(page, 0));
		near(frame.width, 560, 'tile width');
		near(frame.height, card.height - BAR, 'tile height');
		near(frame.y, card.y + BAR, 'under the bar');
		await expect(button(page, 0, 'Snap to tile')).toHaveAttribute('aria-pressed', 'true');

		await button(page, 0, 'Full width').click();
		await expect(button(page, 0, 'Full width')).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(() => widthOf(page, 0)).toBeCloseTo(full, 0);
		await expect.poll(async () => Math.round((await box(frameOf(page, 0))).width)).toBe(Math.round(full));
		await expect(page.getByTestId('announcer')).toContainText('Small Fixed now takes the stage’s width');
		await expect.poll(() => looks(net, ALICE)).toEqual([{ cardWidth: 'full' }, {}]);

		await page.reload();
		await liveAt(page, 0);
		await expect(button(page, 0, 'Full width')).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(() => widthOf(page, 0)).toBeCloseTo(full, 0);

		await button(page, 0, 'Snap to tile').click();
		await expect.poll(() => widthOf(page, 0)).toBeCloseTo(560, 0);
		await expect.poll(() => looks(net, ALICE)).toEqual([{}, {}]);
	});

	test('Actual size keeps the tile’s own size, centred on its colour; Fill height gives it the card’s', async ({ page, net }) => {
		await openOwn(page, net);
		const card = await box(slot(page, 0));
		await button(page, 0, 'Actual size').click();
		await expect.poll(async () => Math.round((await box(frameOf(page, 0))).height)).toBe(400);
		const frame = await box(frameOf(page, 0));
		near(frame.width, 560, 'width');
		near(frame.y + frame.height / 2, card.y + BAR + (card.height - BAR) / 2, 'centred under the bar');
		await expect.poll(() => looks(net, ALICE)).toEqual([{ view: 'actual' }, {}]);

		await button(page, 0, 'Fill height').click();
		await expect.poll(async () => Math.round((await box(frameOf(page, 0))).height)).toBe(Math.round(card.height - BAR));
		await expect.poll(() => looks(net, ALICE)).toEqual([{}, {}]);
	});

	test('a tile that declares no size fills the stage’s width, or takes a landscape or portrait card', async ({ page, net }) => {
		await openOwn(page, net);
		await next(page);
		await liveAt(page, 1);
		const full = await box(slot(page, 1));
		await expect(bar(page, 1).getByRole('group', { name: 'Height' })).toHaveCount(0);
		await expect(button(page, 1, 'Full width')).toHaveAttribute('aria-pressed', 'true');

		await button(page, 1, 'Landscape').click();
		const tall = full.height - BAR;
		await expect.poll(() => widthOf(page, 1)).toBeCloseTo(Math.min((tall * 4) / 3, full.width), 0);
		await expect.poll(() => looks(net, ALICE)).toEqual([{}, { cardWidth: 'landscape' }]);
		await button(page, 1, 'Portrait').click();
		await expect.poll(() => widthOf(page, 1)).toBeCloseTo((tall * 3) / 4, 0);
		await expect.poll(async () => Math.round((await box(frameOf(page, 1))).width)).toBe(Math.round((tall * 3) / 4));
		await button(page, 1, 'Full width').click();
		await expect.poll(() => looks(net, ALICE)).toEqual([{}, {}]);
	});

	test('a choice made while the tile is still starting is the one it runs at', async ({ page, net, context }) => {
		// The directory knows the tile's size, so its card is shaped before the tile has started.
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
		await button(page, 0, 'Actual size').click();
		await expect(button(page, 0, 'Actual size')).toHaveAttribute('aria-pressed', 'true');
		release();
		await liveAt(page, 0);
		await expect.poll(async () => Math.round((await box(frameOf(page, 0))).height)).toBe(400);
	});

	test('until a tile’s size is known, its card offers no width or height to choose', async ({ page, net, context }) => {
		// Not in the directory or the relay's crawl, and its record held back: nothing yet says whether it declares a size.
		await context.route(/com\.atproto\.sync\.listReposByCollection/, (route) => route.fulfill({ json: { repos: [] } }));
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
		await expect(bar(page, 0).getByRole('group')).toHaveCount(0);
		// Its name isn't known yet either: ⋯ is the bar's one button.
		await expect(bar(page, 0).getByRole('button')).toHaveCount(1);
		await bar(page, 0).getByRole('button').click();
		const menu = page.getByRole('menu');
		await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
		await expect(menu.getByRole('menuitemradio')).toHaveCount(0);
		await page.keyboard.press('Escape');
		release();
		await liveAt(page, 0);
		await expect(button(page, 0, 'Snap to tile')).toHaveAttribute('aria-pressed', 'true');
	});

	test('a card too narrow for its switches keeps them in ⋯', async ({ page, net }) => {
		await openOwn(page, net, [TINY, PLAIN]);
		await expect.poll(() => widthOf(page, 0)).toBeCloseTo(240, 0);
		await expect(bar(page, 0).getByRole('group')).toHaveCount(0);
		await button(page, 0, 'Options for Tiny Fixed').click();
		const menu = page.getByRole('menu', { name: 'Tiny Fixed tile' });
		await menu.getByRole('menuitemradio', { name: 'Full width' }).click();
		await expect.poll(() => looks(net, ALICE)).toEqual([{ cardWidth: 'full' }, {}]);
	});

	test('the tile menu offers each card’s widths and heights, the chosen ones checked', async ({ page, net }) => {
		await openOwn(page, net);
		const tab = page.getByRole('tab', { name: 'Small Fixed', exact: true });
		const menu = page.getByRole('menu', { name: 'Small Fixed tile' });
		await tab.click({ button: 'right' });
		await expect(menu.getByRole('menuitemradio', { name: 'Snap to tile' })).toHaveAttribute('aria-checked', 'true');
		await expect(menu.getByRole('menuitemradio', { name: 'Fill height' })).toHaveAttribute('aria-checked', 'true');
		await menu.getByRole('menuitemradio', { name: 'Actual size' }).click();
		await expect.poll(() => looks(net, ALICE)).toEqual([{ view: 'actual' }, {}]);
		await tab.click({ button: 'right' });
		await expect(menu.getByRole('menuitemradio', { name: 'Actual size' })).toHaveAttribute('aria-checked', 'true');
		await expect(menu.getByRole('menuitemradio', { name: 'Landscape' })).toHaveCount(0);
	});

	test('a neighbour’s bar takes no clicks: a press on it goes to that tile', async ({ page, net }) => {
		await openOwn(page, net);
		// Tab passes over it.
		await button(page, 0, 'Options for Small Fixed').focus();
		await page.keyboard.press('Tab');
		expect(await slot(page, 1).evaluate((el) => el.contains(document.activeElement))).toBe(false);
		const other = await box(bar(page, 1));
		await page.mouse.click(other.x + 12, other.y + BAR / 2);
		await liveAt(page, 1);
		expect(looks(net, ALICE)).toEqual([{}, {}]);
	});

	test('moving on from a focused switch keeps the keyboard in the bar, on the new card', async ({ page, net }) => {
		await openOwn(page, net);
		await button(page, 0, 'Full width').focus();
		await page.keyboard.press('ArrowRight');
		await liveAt(page, 1);
		await expect(button(page, 1, 'Full width')).toBeFocused();
	});

	test('a choice that leaves the card too narrow for its switches moves the keyboard to ⋯', async ({ page, net }) => {
		const tiny = await publishTile(net, BOB, TINY);
		seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [tiny], widths: { 0: 'full' } }]);
		await useTestSession(page, ALICE);
		await page.goto('/');
		await liveAt(page, 0);
		await button(page, 0, 'Snap to tile').focus();
		await page.keyboard.press('Enter');
		await expect.poll(() => widthOf(page, 0)).toBeCloseTo(240, 0);
		await expect(button(page, 0, 'Options for Tiny Fixed')).toBeFocused();
	});

	test('a drag that starts on the bar moves between tiles', async ({ page, net }) => {
		await openOwn(page, net);
		const own = await box(bar(page, 0));
		const y = own.y + BAR / 2;
		await page.mouse.move(own.x + 60, y);
		await page.mouse.down();
		await page.mouse.move(own.x + 60 - 300, y, { steps: 12 });
		await page.mouse.up();
		await liveAt(page, 1);
	});
});

test('on a phone, a card’s switches are in ⋯', async ({ page, net, isMobile }) => {
	test.skip(!isMobile, 'a phone');
	await openOwn(page, net);
	await expect(bar(page, 0).getByRole('group')).toHaveCount(0);
	const more = button(page, 0, 'Options for Small Fixed');
	const size = await box(more);
	expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
	// Wider than the phone, the snapped card takes the stage's width and the tile reflows to it.
	const full = await widthOf(page, 1);
	near(await widthOf(page, 0), full, 'snapped to the stage');
	await more.click();
	const menu = page.getByRole('menu', { name: 'Small Fixed tile' });
	await menu.getByRole('menuitemradio', { name: 'Actual size' }).click();
	await expect.poll(() => looks(net, ALICE)).toEqual([{ view: 'actual' }, {}]);
	await expect.poll(async () => Math.round((await box(frameOf(page, 0))).width)).toBe(560);
});

test('a visitor sees each card’s name, and nothing to switch', async ({ page, net }) => {
	await seed(net, BOB);
	await page.goto('/@bob.test');
	await liveAt(page, 0);
	await expect(bar(page, 0)).toContainText('Small Fixed');
	await expect(bar(page, 0).getByRole('button')).toHaveCount(0);
	near(await widthOf(page, 0), Math.min(560, await widthOf(page, 1)), 'snapped');
});

test('an owner who can’t save is offered nothing to switch', async ({ page, net, context }) => {
	await openOwn(page, net);
	await expect(button(page, 0, 'Options for Small Fixed')).toBeVisible();
	await context.setOffline(true);
	await expect(bar(page, 0).getByRole('button')).toHaveCount(0);
	await context.setOffline(false);
	await expect(button(page, 0, 'Options for Small Fixed')).toBeVisible();
});
