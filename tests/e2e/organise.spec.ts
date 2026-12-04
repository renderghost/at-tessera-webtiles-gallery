import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery, tileUri } from './support/tiles';

const HOME = '3home00000001';
const GAMES = '3games0000001';
const WORK = '3work00000001';
const PAGE = 'host.renderg.tessera.page';
const GALLERY = 'host.renderg.tessera.gallery';

async function open(page: Page, net: MockAtNetwork) {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter, plain] },
		{ rkey: GAMES, name: 'Games', tiles: [] },
		{ rkey: WORK, name: 'Work', tiles: [] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

const pageTiles = (net: MockAtNetwork, rkey: string) =>
	(net.record(ALICE.did, PAGE, rkey)?.value as { tiles: { id: string; uri: string; label?: string; emoji?: string }[] }).tiles;
const pageValue = (net: MockAtNetwork, rkey: string) => net.record(ALICE.did, PAGE, rkey)?.value as { name: string; emoji?: string };
const galleryOrder = (net: MockAtNetwork) => (net.record(ALICE.did, GALLERY, 'self')?.value as { pages: string[] }).pages.map((u) => u.split('/').pop());

async function organise(page: Page) {
	await page.getByRole('button', { name: 'Organise' }).click();
	const sheet = page.getByRole('dialog', { name: 'Organise' });
	await expect(sheet).toBeVisible();
	return sheet;
}

const disclosure = (sheet: Locator, name: string) => sheet.getByRole('button', { name: `Tiles on ${name}` });

test('edit mode shows handles and remove buttons', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'edit mode is for the tab strip and side rail');
	await open(page, net);
	await page.getByRole('button', { name: 'Edit', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();

	const strip = page.getByTestId('tab-strip');
	await expect(strip.locator('.handle')).toHaveCount(2);
	await expect(strip.getByRole('textbox', { name: 'Rename Counter' })).toHaveValue('Counter');
	await expect(strip.getByRole('button', { name: 'Remove Plain' })).toBeVisible();
	const rail = page.getByRole('navigation', { name: 'Pages' });
	await expect(rail.locator('.handle')).toHaveCount(3);
	await expect(rail.getByRole('textbox', { name: 'Rename Games' })).toHaveValue('Games');
	await expect(rail.getByRole('button', { name: 'Delete Work' })).toBeVisible();

	// The carousel stays usable: a tile's row takes you to it.
	await strip.getByRole('textbox', { name: 'Rename Plain' }).focus();
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');

	// Names save as you leave the field.
	const field = strip.getByRole('textbox', { name: 'Rename Counter' });
	await field.fill('Clicker');
	await field.press('Enter');
	await expect.poll(() => pageTiles(net, HOME)[0].label).toBe('Clicker');
	await rail.getByRole('textbox', { name: 'Rename Games' }).fill('Play');
	await rail.getByRole('textbox', { name: 'Rename Games' }).press('Tab');
	await expect.poll(() => pageValue(net, GAMES).name).toBe('Play');

	await strip.getByRole('button', { name: 'Remove Plain' }).click();
	await page.getByRole('dialog', { name: 'Remove ‘Plain’ from Home?' }).getByRole('button', { name: 'Remove' }).click();
	await expect.poll(() => pageTiles(net, HOME).length).toBe(1);

	await page.getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByRole('tab', { name: 'Clicker' })).toBeVisible();
	await expect(page.locator('.handle')).toHaveCount(0);
});

test('on a phone, Organise stands in for edit mode', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'phone header');
	await open(page, net);
	await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Organise' })).toBeVisible();
});

test('organise: keyboard reorder page and announce', async ({ page, net }) => {
	await open(page, net);
	const sheet = await organise(page);
	const names = () => sheet.getByRole('textbox', { name: /^Rename / }).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
	await expect.poll(names).toEqual(['Home', 'Games', 'Work']);

	// Announced from inside the sheet: a live region behind a modal dialog is inert, so it would go unheard.
	const work = disclosure(sheet, 'Work');
	await work.focus();
	await page.keyboard.press('Alt+ArrowUp');
	await expect(sheet.getByTestId('announcer')).toContainText('Moved page Work to position 2 of 3');
	await expect(work).toBeFocused();
	await page.keyboard.press('Alt+ArrowUp');
	await expect(sheet.getByTestId('announcer')).toContainText('Moved page Work to position 1 of 3');
	await expect(work).toBeFocused();
	await expect.poll(() => galleryOrder(net)).toEqual([WORK, HOME, GAMES]);
	await expect.poll(names).toEqual(['Work', 'Home', 'Games']);

	// Tiles move the same way, within their page.
	await disclosure(sheet, 'Home').click();
	await expect(disclosure(sheet, 'Home')).toHaveAttribute('aria-expanded', 'true');
	const removePlain = sheet.getByRole('button', { name: 'Remove Plain' });
	await removePlain.focus();
	await page.keyboard.press('Alt+ArrowUp');
	await expect(sheet.getByTestId('announcer')).toContainText('Moved Plain to position 1 of 2');
	await expect(removePlain).toBeFocused();
	await expect.poll(() => pageTiles(net, HOME).map((t) => t.uri)).toEqual([tileUri(BOB, PLAIN), tileUri(BOB, COUNTER)]);
	// The sheet is still open: the arrow keys didn't reach anything behind it.
	await expect(sheet).toBeVisible();
});

test('organise: move tile to another page', async ({ page, net }) => {
	await open(page, net);
	const sheet = await organise(page);
	await disclosure(sheet, 'Home').click();
	await sheet.getByRole('button', { name: 'Move Counter to…' }).click();
	await sheet.getByRole('menu', { name: 'Move Counter to' }).getByRole('menuitem', { name: 'Games' }).click();
	await expect(page.getByTestId('announcer')).toContainText('Moved Counter to Games');
	await expect.poll(() => pageTiles(net, GAMES).map((t) => t.uri)).toEqual([tileUri(BOB, COUNTER)]);
	await expect.poll(() => pageTiles(net, HOME).map((t) => t.uri)).toEqual([tileUri(BOB, PLAIN)]);
	await expect(disclosure(sheet, 'Games')).toContainText('1');
});

test('organise: drag a tile onto another page', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'mouse drag');
	await open(page, net);
	const sheet = await organise(page);
	await disclosure(sheet, 'Home').click();
	const handle = sheet.locator(`[data-tile-row="${HOME}-e1"] .handle`);
	const target = sheet.locator(`[data-drop-page="${WORK}"]`);
	const a = (await handle.boundingBox())!;
	const b = (await target.boundingBox())!;
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 10, { steps: 2 });
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
	await expect(target).toHaveClass(/drop-here/);
	await page.mouse.up();
	await expect(page.getByTestId('announcer')).toContainText('Moved Plain to Work');
	await expect.poll(() => pageTiles(net, WORK).map((t) => t.uri)).toEqual([tileUri(BOB, PLAIN)]);
});

test('organise: rename and emoji from the sheet', async ({ page, net }) => {
	await open(page, net);
	const sheet = await organise(page);
	const name = sheet.getByRole('textbox', { name: 'Rename Games' });
	await name.fill('Play');
	await name.press('Enter');
	await expect.poll(() => pageValue(net, GAMES).name).toBe('Play');
	// Enter saves; it doesn't close the sheet.
	await expect(sheet).toBeVisible();

	await sheet.getByRole('button', { name: 'Emoji for Play' }).click();
	const picker = page.getByRole('dialog', { name: 'Choose an emoji for Play' });
	await picker.getByRole('searchbox', { name: 'Search emoji' }).fill('abacus');
	await picker.getByRole('gridcell', { name: 'abacus' }).click();
	await expect.poll(() => pageValue(net, GAMES).emoji).toBe('🧮');

	await disclosure(sheet, 'Home').click();
	await sheet.getByRole('button', { name: 'Remove Counter' }).click();
	await page.getByRole('dialog', { name: 'Remove ‘Counter’ from Home?' }).getByRole('button', { name: 'Remove' }).click();
	await expect.poll(() => pageTiles(net, HOME).map((t) => t.uri)).toEqual([tileUri(BOB, PLAIN)]);
	await expect(sheet).toBeVisible();

	await sheet.getByRole('button', { name: 'Done' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('button', { name: 'Organise' })).toBeFocused();
});

test('the Organise sheet has no serious accessibility violations', async ({ page, net }) => {
	await open(page, net);
	const sheet = await organise(page);
	await disclosure(sheet, 'Home').click();
	await expect(sheet.getByRole('button', { name: 'Remove Plain' })).toBeVisible();
	const results = await new AxeBuilder({ page: page as never }).include('dialog[open]').analyze();
	const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
	expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});
