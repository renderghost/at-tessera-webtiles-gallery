import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, WIDE, publishTile, seedGallery } from './support/tiles';

const HOME = '3home00000001';
const GAMES = '3games0000001';
const PAGE = 'host.renderg.tessera.page';
const GALLERY = 'host.renderg.tessera.gallery';

async function open(page: Page, net: MockAtNetwork) {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	const wide = await publishTile(net, BOB, WIDE);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter, plain, wide] },
		{ rkey: GAMES, name: 'Games', tiles: [] }
	]);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '0');
	// Names come from the tiles themselves: wait until the first has loaded and said what it's called.
	await expect(page.locator(`[data-testid="slot"][data-key="${HOME}-e0"]`)).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

const tileIds = (net: MockAtNetwork) => (net.record(ALICE.did, PAGE, HOME)?.value as { tiles: { id: string }[] }).tiles.map((t) => t.id);
const galleryOrder = (net: MockAtNetwork) => (net.record(ALICE.did, GALLERY, 'self')?.value as { pages: string[] }).pages.map((u) => u.split('/').pop());
const writes = (net: MockAtNetwork) => net.calls.filter((c) => c.method === 'com.atproto.repo.putRecord' || c.method === 'com.atproto.repo.applyWrites').length;

/** True when the element is what's drawn at its own centre: nothing (a modal sheet, say) covers it. */
async function onTop(page: Page, testId: string) {
	const box = (await page.getByTestId(testId).boundingBox())!;
	return page.evaluate(
		([x, y, id]) => !!document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${id}"]`),
		[box.x + box.width / 2, box.y + box.height / 2, testId]
	);
}

test('⌥→ moves tile and announces', async ({ page, net }) => {
	await open(page, net);
	await page.keyboard.press('Alt+ArrowRight');
	await expect(page.getByTestId('announcer')).toContainText('Moved Counter to position 2 of 3');
	await expect.poll(() => tileIds(net)).toEqual([`${HOME}-e1`, `${HOME}-e0`, `${HOME}-e2`]);
	// The tile you moved is still the one in front of you.
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');

	await page.keyboard.press('Alt+ArrowLeft');
	await page.keyboard.press('Alt+ArrowLeft');
	await expect(page.getByTestId('announcer')).toContainText('Counter is already first');

	await page.keyboard.press('Alt+ArrowDown');
	await expect(page.getByTestId('announcer')).toContainText('Moved page Home to position 2 of 2');
	await expect.poll(() => galleryOrder(net)).toEqual([GAMES, HOME]);
	await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('⌥→ on a focused tab moves it and keeps focus', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'the tab strip is the larger screens’');
	await open(page, net);
	const counter = page.getByRole('tab', { name: 'Counter', exact: true });
	await counter.focus();
	await page.keyboard.press('Alt+ArrowRight');
	await expect(page.getByTestId('announcer')).toContainText('Moved Counter to position 2 of 3');
	await expect(page.getByTestId('tab-strip').locator('.name')).toHaveText(['Plain', 'Counter', 'Wide Banner']);
	await expect(counter).toBeFocused();
});

test('conflict twice shows reloaded notice', async ({ page, net }) => {
	await open(page, net);
	let refusals = 0;
	net.refuse = (method) => (method === 'com.atproto.repo.putRecord' && refusals++ < 2 ? { status: 400, error: 'InvalidSwap' } : undefined);
	await page.getByRole('button', { name: 'Organise' }).click();
	const sheet = page.getByRole('dialog', { name: 'Organise' });
	const name = sheet.getByRole('textbox', { name: 'Rename Games' });
	await name.fill('Play');
	await name.press('Enter');

	const notice = page.getByTestId('notice');
	await expect(notice).toContainText('Changed on another device. We’ve reloaded your gallery.');
	// Shown above the open sheet, not behind it.
	expect(await onTop(page, 'notice')).toBe(true);
	await expect.poll(() => (net.record(ALICE.did, PAGE, GAMES)?.value as { name: string }).name).toBe('Games');
	await expect(name).toHaveValue('Games');

	await sheet.getByRole('button', { name: 'Done' }).click();
	await notice.getByRole('button', { name: 'Dismiss' }).click();
	await expect(notice).toHaveCount(0);
});

test('expired session shows reauth prompt and disables editing', async ({ page, net }) => {
	await open(page, net);
	net.refuse = (method) =>
		method.startsWith('com.atproto.repo.') && method !== 'com.atproto.repo.getRecord' && method !== 'com.atproto.repo.listRecords'
			? { status: 401, error: 'ExpiredToken' }
			: undefined;
	await page.keyboard.press('Alt+ArrowRight');

	const prompt = page.getByTestId('reauth');
	await expect(prompt).toContainText('Your session has ended');
	await expect(page.getByText('Your session has ended')).toHaveCount(1);
	expect(await onTop(page, 'reauth')).toBe(true);
	// Nothing left to edit with.
	await expect(page.getByRole('button', { name: 'Organise' })).toHaveCount(0);
	await expect(page.getByTestId('plus-slot')).toHaveCount(0);
	const before = writes(net);
	await page.keyboard.press('Alt+ArrowRight');
	await page.waitForTimeout(300);
	expect(writes(net)).toBe(before);
	// The move that failed was put back.
	await expect.poll(() => tileIds(net)).toEqual([`${HOME}-e0`, `${HOME}-e1`, `${HOME}-e2`]);
	await expect(page.getByTestId('stage')).toBeVisible();

	// Signing in again starts at the account's own server.
	const leaving = page.waitForRequest((req) => req.url().startsWith('https://pds.test/.well-known/oauth-protected-resource'));
	await prompt.getByRole('button', { name: 'Sign in again' }).click();
	await leaving;
});
