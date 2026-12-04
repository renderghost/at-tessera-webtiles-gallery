import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, LINKER, PLAIN, TALL, WIDE, publishTile, seedGallery, serveDirectory, tileFrame, tileUri } from './support/tiles';

const HOME = '3home00000001';
const GAMES = '3games0000001';

/** Three published tiles, listed on appmosphe.re; optionally a gallery for Alice with Plain on Home. */
async function setup(net: MockAtNetwork, opts: { gallery?: boolean; listed?: boolean } = {}) {
	const { gallery = true, listed = true } = opts;
	await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	await publishTile(net, ALICE, WIDE);
	if (listed) {
		serveDirectory(net, [
			{ actor: BOB, tile: COUNTER, categories: ['games', 'tools'], likeCount: 5, createdAt: '2026-11-03T00:00:00.000Z', description: 'Counts things up' },
			{ actor: BOB, tile: PLAIN, categories: ['art'], likeCount: 12, createdAt: '2026-11-01T00:00:00.000Z' },
			{ actor: ALICE, tile: WIDE, categories: ['art', 'games'], likeCount: 1, createdAt: '2026-11-05T00:00:00.000Z' }
		]);
	}
	if (gallery) {
		seedGallery(net, ALICE, [
			{ rkey: HOME, name: 'Home', tiles: [plain] },
			{ rkey: GAMES, name: 'Games', tiles: [] }
		]);
	}
}

const sheet = (page: Page) => page.getByRole('dialog', { name: /^(Add|Browse) tiles$/ });
const card = (page: Page, name: string) => sheet(page).getByRole('article', { name });
const cardNames = (page: Page) => sheet(page).getByRole('article').getByRole('heading').allTextContents();

async function openFromGallery(page: Page) {
	await expect(page.getByTestId('stage')).toBeVisible();
	await page.keyboard.press('End');
	await page.getByTestId('plus-card').click();
	await expect(sheet(page)).toBeVisible();
	await expect(page).toHaveURL(/\/directory$/);
}

test('search filters cards', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await page.goto('/directory');
	await expect(sheet(page).getByRole('article')).toHaveCount(3);
	const search = sheet(page).getByRole('searchbox', { name: 'Search tiles' });
	await search.fill('count');
	await expect.poll(() => cardNames(page)).toEqual(['Counter']);
	await search.fill('alice');
	await expect.poll(() => cardNames(page)).toEqual(['Wide Banner']);
	await search.fill('zzz');
	await expect(sheet(page).getByText('No tiles match “zzz”.')).toBeVisible();
	await search.fill('');
	await expect(sheet(page).getByRole('article')).toHaveCount(3);
});

test('category chip filters', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await page.goto('/directory');
	const chips = sheet(page).getByRole('group', { name: 'Categories' });
	await expect(chips.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await chips.getByRole('button', { name: 'art' }).click();
	await expect(chips.getByRole('button', { name: 'art' })).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => cardNames(page)).toEqual(['Wide Banner', 'Plain']);
	await chips.getByRole('button', { name: 'All' }).click();
	await expect(sheet(page).getByRole('article')).toHaveCount(3);
});

test('sort and author filter', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await page.goto('/directory');
	await expect.poll(() => cardNames(page)).toEqual(['Wide Banner', 'Counter', 'Plain']);
	await sheet(page).getByRole('combobox', { name: 'Sort' }).selectOption({ label: 'Most liked' });
	await expect.poll(() => cardNames(page)).toEqual(['Plain', 'Counter', 'Wide Banner']);
	await card(page, 'Counter').getByRole('button', { name: 'Show tiles by @bob.test' }).click();
	await expect.poll(() => cardNames(page)).toEqual(['Plain', 'Counter']);
	await sheet(page).getByRole('button', { name: 'Clear author filter' }).click();
	await expect(sheet(page).getByRole('article')).toHaveCount(3);
	await expect(sheet(page).getByText('Directory from appmosphe.re')).toBeVisible();
});

test('Add keeps sheet open and marks card', async ({ page, net }) => {
	await setup(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await openFromGallery(page);
	await card(page, 'Counter').getByRole('button', { name: 'Add', exact: true }).click();
	await expect(card(page, 'Counter').getByText('Added')).toBeVisible();
	await expect(sheet(page)).toBeVisible();
	await expect
		.poll(() => (net.record(ALICE.did, 'host.renderg.tessera.page', HOME)?.value as { tiles: { uri: string }[] }).tiles.map((t) => t.uri))
		.toEqual([tileUri(BOB, PLAIN), tileUri(BOB, COUNTER)]);
	await sheet(page).getByRole('button', { name: 'Close' }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByTestId('slot')).toHaveCount(2);
});

test('Add & open closes and centres new tile', async ({ page, net }) => {
	await setup(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await openFromGallery(page);
	await card(page, 'Counter').getByRole('button', { name: 'Add & open' }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
	await expect(page.getByTestId('stage')).toHaveAttribute('data-settled', 'true');
	await expect(page.getByRole('group', { name: '2 of 3: Counter' })).toBeVisible();
	const frame = await tileFrame(page, '#inc');
	await expect(frame.locator('#count')).toHaveText('0');
});

test('first add asks to make gallery public', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await useTestSession(page, ALICE);
	await page.goto('/directory');
	const confirm = page.getByRole('dialog', { name: 'Your gallery is public' });

	await card(page, 'Counter').getByRole('button', { name: 'Add', exact: true }).click();
	await expect(confirm).toBeVisible();
	await expect(confirm.getByText('Anyone can see your pages at tessera.renderg.host/@alice.test.')).toBeVisible();
	await confirm.getByRole('button', { name: 'Not now' }).click();
	await expect(confirm).toBeHidden();
	await expect(card(page, 'Counter').getByText('Added')).toHaveCount(0);
	expect(net.record(ALICE.did, 'host.renderg.tessera.gallery', 'self')).toBeUndefined();

	await card(page, 'Counter').getByRole('button', { name: 'Add', exact: true }).click();
	await confirm.getByRole('button', { name: 'Make my gallery' }).click();
	await expect(card(page, 'Counter').getByText('Added')).toBeVisible();
	await expect.poll(() => net.record(ALICE.did, 'host.renderg.tessera.gallery', 'self')).toBeDefined();
});

test('already-added card offers Go to it', async ({ page, net }) => {
	await setup(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await openFromGallery(page);
	const plain = card(page, 'Plain');
	await expect(plain.getByText('On Home')).toBeVisible();
	await expect(plain.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
	await plain.getByRole('button', { name: 'Go to it' }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '0');
	await expect(page.getByRole('group', { name: '1 of 2: Plain' })).toBeVisible();
});

test('appmosphe.re down falls back to relay and says so', async ({ page, net }) => {
	await setup(net, { gallery: false, listed: false });
	net.appmosphere = () => ({ status: 503, body: { error: 'Unavailable' } });
	await page.goto('/directory');
	await expect(sheet(page).getByRole('article')).toHaveCount(3);
	await expect(card(page, 'Counter')).toBeVisible();
	await expect(sheet(page).getByText('Directory from the AT network (search limited)')).toBeVisible();
});

test('preview runs the tile in the sheet and closes on dismiss', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await page.goto('/directory');
	await card(page, 'Counter').getByRole('button', { name: 'Preview' }).click();
	const preview = page.getByRole('dialog', { name: 'Preview: Counter' });
	await expect(preview).toBeVisible();
	const frame = await tileFrame(page, '#inc');
	await frame.locator('#inc').click();
	await expect(frame.locator('#count')).toHaveText('1');
	await preview.getByRole('button', { name: 'Close preview' }).click();
	await expect(preview).toBeHidden();
	await expect(page.locator('iframe')).toHaveCount(0);
	await expect(sheet(page)).toBeVisible();
});

test('a preview draws a tall tile at the stage’s zoom, scrolling inside a full-height space', async ({ page, net }) => {
	await publishTile(net, BOB, TALL);
	serveDirectory(net, [{ actor: BOB, tile: TALL, categories: ['art'], likeCount: 0, createdAt: '2026-11-03T00:00:00.000Z' }]);
	await page.goto('/directory');
	await card(page, 'Tall Fixed').getByRole('button', { name: 'Preview' }).click();
	const preview = page.getByRole('dialog', { name: 'Preview: Tall Fixed' });
	const frame = await tileFrame(page, '#top');
	await expect(frame.locator('#top')).toBeVisible();
	const space = (await preview.locator('.tile').boundingBox())!;
	const viewport = (await preview.locator('.viewport').boundingBox())!;
	const shown = (await preview.locator('iframe').boundingBox())!;
	const zoom = Math.min(1.5, Math.max(1, space.height / 800));
	expect(shown.width / 400).toBeCloseTo(Math.min(zoom, space.width / 400), 2);
	expect(space.height).toBeGreaterThan(viewport.height - 40);
	const window = preview.locator('.window');
	expect(await window.evaluate((w) => w.scrollHeight > w.clientHeight + 1)).toBe(true);
	// A tile drawn smaller than its own size (wider than a phone) is measured by the loader as drawn, so it is
	// guarded for a moment after it settles (up to 4 s on a touch screen), and the guard takes no scroll.
	await expect(page.locator('.tile-shield')).toHaveCount(0, { timeout: 6_000 });
	await page.mouse.move(space.x + space.width / 2, space.y + space.height / 2);
	await page.mouse.wheel(0, 400);
	await expect.poll(() => window.evaluate((w) => w.scrollTop)).toBeGreaterThan(0);
});

test('a full page takes no more tiles, and says so', async ({ page, net }) => {
	await setup(net, { gallery: false });
	const plain = tileUri(BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: Array.from({ length: 500 }, () => plain) }]);
	await useTestSession(page, ALICE);
	await page.goto('/directory');
	await expect(sheet(page).getByText('Home holds the most a page can: 500 tiles. Go to another page to add more.')).toBeVisible();
	await expect(card(page, 'Counter').getByRole('button', { name: /^Add/ })).toHaveCount(0);
});

test('a link from a previewed tile asks first', async ({ page, net }) => {
	await publishTile(net, BOB, LINKER);
	serveDirectory(net, [{ actor: BOB, tile: LINKER, categories: ['tools'], likeCount: 0, createdAt: '2026-11-03T00:00:00.000Z' }]);
	await page.goto('/directory');
	const opened: string[] = [];
	page.context().on('page', (p) => opened.push(p.url()));
	await card(page, 'Linker').getByRole('button', { name: 'Preview' }).click();
	const frame = await tileFrame(page, '#out');
	await frame.locator('#out').click();
	const prompt = page.getByRole('dialog', { name: 'This tile wants to open a page on example.com' });
	await expect(prompt).toBeVisible();
	await expect(prompt.getByRole('button', { name: 'Dismiss' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(prompt).toBeHidden();
	await expect(page.getByRole('dialog', { name: 'Preview: Linker' })).toBeVisible();
	expect(opened).toEqual([]);
});

test('signed out: browse and preview only', async ({ page, net }) => {
	await setup(net, { gallery: false });
	await page.goto('/');
	await page.getByRole('link', { name: 'Browse tiles' }).click();
	await expect(sheet(page)).toBeVisible();
	await expect(sheet(page).getByRole('link', { name: 'Sign in to add tiles' })).toBeVisible();
	await expect(card(page, 'Counter').getByRole('button', { name: 'Preview' })).toBeVisible();
	await expect(sheet(page).getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(sheet(page)).toBeHidden();
	await expect(page.getByRole('heading', { name: 'Your gallery of web tiles' })).toBeVisible();
});

test('the open sheet has no serious accessibility violations', async ({ page, net }) => {
	await setup(net);
	await useTestSession(page, ALICE);
	await page.goto('/directory');
	await expect(card(page, 'Plain')).toBeVisible();
	const results = await new AxeBuilder({ page: page as never }).include('dialog[open]').analyze();
	const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
	expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});
