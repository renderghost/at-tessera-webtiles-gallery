import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, WIDE, publishTile, seedGallery, serveDirectory, tileUri } from './support/tiles';

const HOME = '3home00000001';
const PAGE = 'host.renderg.tessera.page';

const pageUris = (net: MockAtNetwork) => (net.record(ALICE.did, PAGE, HOME)?.value as { tiles: { uri: string }[] }).tiles.map((t) => t.uri);

async function openForm(page: Page, net: MockAtNetwork) {
	await useTestSession(page, ALICE);
	await page.goto('/directory');
	const sheet = page.getByRole('dialog', { name: 'Add tiles' });
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: 'Add from link' }).click();
	const form = page.getByRole('dialog', { name: 'Add from link' });
	await expect(form).toBeVisible();
	return form;
}

test('each of the three link forms resolves and adds', async ({ page, net }) => {
	// Only in the PDS, not in appmosphe.re's listing: the link must still find them.
	await publishTile(net, BOB, COUNTER);
	await publishTile(net, BOB, PLAIN);
	await publishTile(net, BOB, WIDE);
	serveDirectory(net, []);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [] }]);
	const form = await openForm(page, net);
	const field = form.getByRole('textbox', { name: 'Paste a tile link' });
	await expect(field).toBeFocused();

	// at:// URI
	await field.fill(tileUri(BOB, COUNTER));
	await expect(form.getByRole('heading', { name: 'Counter' })).toBeVisible();
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect.poll(() => pageUris(net)).toEqual([tileUri(BOB, COUNTER)]);
	await expect(form.getByText('Added · On Home')).toBeVisible();

	// appmosphe.re address
	await field.fill(`https://appmosphe.re/@${BOB.handle}/${PLAIN.rkey}`);
	await expect(form.getByRole('heading', { name: 'Plain' })).toBeVisible();
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect.poll(() => pageUris(net)).toEqual([tileUri(BOB, COUNTER), tileUri(BOB, PLAIN)]);

	// @handle/rkey, then Add & open: the sheet closes and the gallery shows it.
	await field.fill(`@${BOB.handle}/${WIDE.rkey}`);
	await expect(form.getByRole('heading', { name: 'Wide Banner' })).toBeVisible();
	await form.getByRole('button', { name: 'Add & open' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect.poll(() => pageUris(net)).toEqual([tileUri(BOB, COUNTER), tileUri(BOB, PLAIN), tileUri(BOB, WIDE)]);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '2');

	// A tile already on the page offers Go to it instead.
	await page.goto('/directory');
	await page.getByRole('dialog', { name: 'Add tiles' }).getByRole('button', { name: 'Add from link' }).click();
	const again = page.getByRole('dialog', { name: 'Add from link' });
	await again.getByRole('textbox', { name: 'Paste a tile link' }).fill(tileUri(BOB, COUNTER));
	await expect(again.getByRole('button', { name: 'Go to it' })).toBeVisible();
});

test('wrong collection shows error', async ({ page, net }) => {
	serveDirectory(net, []);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [] }]);
	const form = await openForm(page, net);
	const field = form.getByRole('textbox', { name: 'Paste a tile link' });

	await field.fill(`at://${BOB.did}/app.bsky.feed.post/3kabc2defgh22`);
	await expect(form.getByRole('alert')).toHaveText('That link isn’t a tile.');
	await expect(field).toHaveAttribute('aria-invalid', 'true');

	await field.fill('hello there');
	await expect(form.getByRole('alert')).toHaveText('That doesn’t look like a tile link.');

	await field.fill(`@nobody-here.test/${PLAIN.rkey}`);
	await expect(form.getByRole('alert')).toHaveText('We couldn’t find that account.');

	await field.fill(`at://${BOB.did}/ing.dasl.masl/3nosuchtile22`);
	await expect(form.getByRole('alert')).toHaveText('That tile doesn’t exist.');

	// Escape closes the form, not the directory behind it.
	await field.press('Escape');
	await expect(form).toBeHidden();
	await expect(page.getByRole('dialog', { name: 'Add tiles' })).toBeVisible();
	await expect(page.getByRole('dialog', { name: 'Add tiles' }).getByRole('button', { name: 'Add from link' })).toBeFocused();
});
