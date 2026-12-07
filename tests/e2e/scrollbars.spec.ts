/**
 * Checks that need the browser's scroll bars, which a headless browser hides by default.
 * Desktop only: a phone's scroll bars are overlays that take no room and no mouse.
 */
import { expect, test } from './support/fixtures';
import { ALICE, BOB } from './support/network';
import { useTestSession } from './support/test-session';
import { PLAIN, TALL, publishTile, seedGallery } from './support/tiles';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const HOME = '3home00000001';
const windowOf = (page: import('@playwright/test').Page) => page.locator('.frame-wrap[data-key="3home00000001-e0"] .frame-view');

test.beforeEach(async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'a scroll bar that takes room and a mouse');
	const tall = await publishTile(net, BOB, TALL);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		// Snap and Actual size: the tall tile runs at its own size and its card, as wide as it, scrolls.
		{ rkey: HOME, name: 'Home', tiles: [tall, plain], views: { 0: 'actual' } },
		{ rkey: '3games0000001', name: 'Games', tiles: [plain] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.locator(`[data-testid="slot"][data-key="${HOME}-e0"]`)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
});

test('a scrolling tile’s scroll bar sits beside it, not over it', async ({ page }) => {
	const view = windowOf(page);
	const room = await view.evaluate((v) => {
		const frame = v.querySelector('iframe')!;
		return { client: v.clientWidth, frame: frame.offsetWidth, left: frame.offsetLeft, bar: (v as HTMLElement).offsetWidth - v.clientWidth };
	});
	expect(room.bar).toBeGreaterThan(0);
	// The card is the tile's width and the bar's: nothing to scroll sideways, the tile at its left edge.
	expect(Math.abs(room.client - room.frame)).toBeLessThan(2);
	expect(room.left).toBeLessThan(2);
	expect(await view.evaluate((v) => v.scrollWidth <= v.clientWidth + 1)).toBe(true);
});

test('dragging a tall tile’s scroll bar scrolls it, and changes neither tile nor page', async ({ page }) => {
	const view = windowOf(page);
	const edge = (await view.boundingBox())!;
	const x = edge.x + edge.width - 4;
	await page.mouse.move(x, edge.y + 24);
	await page.mouse.down();
	await page.mouse.move(x, edge.y + 224, { steps: 12 });
	await page.mouse.up();
	await expect.poll(() => view.evaluate((v) => v.scrollTop)).toBeGreaterThan(0);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '0');
	await expect(page.getByTestId('stage')).toHaveAttribute('aria-label', 'Home tiles');
});
