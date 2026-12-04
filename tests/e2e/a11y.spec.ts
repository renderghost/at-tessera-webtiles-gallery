/**
 * WCAG 2.2 AA (§12): axe on every surface in both themes, the main flows by keyboard alone, and
 * touch targets of at least 44 px on a phone.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, publishTile, seedGallery, serveDirectory, type Listing } from './support/tiles';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const HOME = '3home00000001';
const GAMES = '3games0000001';
const PAGE = 'host.renderg.tessera.page';

/** Serious and critical violations, one line each; tiles' own frames are their authors' to fix. */
async function violations(page: Page, within?: string): Promise<string[]> {
	// Mid-fade colours aren't the ones people read: let entrances finish (spinners run forever).
	await page.waitForFunction(() =>
		document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity)
	);
	let audit = new AxeBuilder({ page: page as never }).withTags(TAGS).exclude('iframe');
	if (within) audit = audit.include(within);
	const { violations } = await audit.analyze();
	return violations
		.filter((v) => v.impact === 'serious' || v.impact === 'critical')
		.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function seed(net: MockAtNetwork) {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [
		{ rkey: HOME, name: 'Home', tiles: [counter, plain] },
		{ rkey: GAMES, name: 'Games', tiles: [] }
	]);
	return { counter, plain };
}

async function openGallery(page: Page, net: MockAtNetwork) {
	await seed(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();
}

async function organise(page: Page) {
	await page.getByRole('button', { name: 'Organise' }).click();
	const sheet = page.getByRole('dialog', { name: 'Organise' });
	await expect(sheet).toBeVisible();
	return sheet;
}

const listings: Listing[] = [
	{ actor: BOB, tile: COUNTER, categories: ['games'], likeCount: 3, createdAt: '2026-11-02T00:00:00.000Z' },
	{ actor: BOB, tile: PLAIN, categories: ['tools'], likeCount: 1, createdAt: '2026-11-01T00:00:00.000Z' }
];

for (const scheme of ['light', 'dark'] as const) {
	test.describe(`${scheme} theme`, () => {
		test.use({ colorScheme: scheme });

		test('landing page', async ({ page }) => {
			await page.goto('/');
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			expect(await violations(page)).toEqual([]);
		});

		test('gallery', async ({ page, net }) => {
			await openGallery(page, net);
			expect(await violations(page)).toEqual([]);
		});

		test('sign-in with account suggestions open', async ({ page, net }) => {
			void net;
			await page.goto('/');
			await page.getByRole('combobox', { name: 'Your handle' }).pressSequentially('ali');
			await expect(page.getByRole('option', { name: /alice\.test/ })).toBeVisible();
			await page.keyboard.press('ArrowDown');
			expect(await violations(page)).toEqual([]);
		});

		test('gallery in edit mode', async ({ page, net }, info) => {
			test.skip(info.project.name !== 'desktop', 'edit mode is a pointer-and-keyboard mode; phones hold to edit');
			await openGallery(page, net);
			await page.getByRole('button', { name: 'Edit' }).click();
			await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
			expect(await violations(page)).toEqual([]);
		});

		test('directory', async ({ page, net }) => {
			await seed(net);
			serveDirectory(net, listings);
			await useTestSession(page, ALICE);
			await page.goto('/directory');
			await expect(page.getByRole('dialog', { name: 'Add tiles' }).getByRole('article').first()).toBeVisible();
			expect(await violations(page, 'dialog[open]')).toEqual([]);
		});

		test('add from link', async ({ page, net }) => {
			await seed(net);
			serveDirectory(net, []);
			await useTestSession(page, ALICE);
			await page.goto('/directory');
			await page.getByRole('button', { name: 'Add from link' }).click();
			await expect(page.getByRole('dialog', { name: 'Add from link' })).toBeVisible();
			expect(await violations(page, 'dialog[open]')).toEqual([]);
		});

		test('organise, a confirmation and the emoji picker', async ({ page, net }) => {
			await openGallery(page, net);
			const sheet = await organise(page);
			await sheet.getByRole('button', { name: 'Tiles on Home' }).click();
			expect(await violations(page, 'dialog[open]')).toEqual([]);

			await sheet.getByRole('button', { name: 'Delete Games' }).click();
			const confirm = page.getByRole('dialog', { name: /^Delete ‘Games’/ });
			await expect(confirm).toBeVisible();
			expect(await violations(page, 'dialog[open]')).toEqual([]);
			await confirm.getByRole('button', { name: 'Cancel' }).click();

			await sheet.getByRole('button', { name: 'Emoji for Games' }).click();
			const picker = page.getByRole('dialog', { name: 'Choose an emoji for Games' });
			await expect(picker).toBeVisible();
			expect(await violations(page, 'dialog[open]')).toEqual([]);
		});
	});
}

/** Tab forward until `target` has focus; fails if it never does. */
async function tabTo(page: Page, target: Locator, limit = 60) {
	for (let i = 0; i < limit; i++) {
		if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target).toBeFocused();
}

test('keyboard only: add a tile from the directory', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'a keyboard');
	const counter = await publishTile(net, BOB, COUNTER);
	await publishTile(net, BOB, PLAIN);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [counter] }]);
	serveDirectory(net, listings);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();

	// Arrow keys, Home and End move the carousel from anywhere outside a field.
	await page.keyboard.press('End');
	await tabTo(page, page.getByRole('button', { name: 'Add tiles' }));
	await page.keyboard.press('Enter');
	const sheet = page.getByRole('dialog', { name: 'Add tiles' });
	await expect(sheet).toBeVisible();
	await tabTo(page, sheet.getByRole('article', { name: 'Plain' }).getByRole('button', { name: 'Add', exact: true }));
	await page.keyboard.press('Enter');
	await expect.poll(() => (net.record(ALICE.did, PAGE, HOME)?.value as { tiles: { uri: string }[] }).tiles.length).toBe(2);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
});

test('keyboard only: rename a page', async ({ page, net }) => {
	await openGallery(page, net);
	await tabTo(page, page.getByRole('button', { name: 'Organise' }));
	await page.keyboard.press('Enter');
	const sheet = page.getByRole('dialog', { name: 'Organise' });
	await expect(sheet).toBeVisible();
	await tabTo(page, sheet.getByRole('textbox', { name: 'Rename Games' }));
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.type('Play');
	await page.keyboard.press('Enter');
	await expect.poll(() => (net.record(ALICE.did, PAGE, GAMES)?.value as { name: string }).name).toBe('Play');
	await tabTo(page, sheet.getByRole('button', { name: 'Done' }));
	await page.keyboard.press('Enter');
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('button', { name: 'Organise' })).toBeFocused();
});

/** Every control on screen smaller than 44 × 44 px, named. */
async function smallTargets(page: Page, within = 'body'): Promise<string[]> {
	return page.locator(within).evaluate((root) => {
		const controls = root.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, [role="tab"], [role="menuitem"], [role="gridcell"], [role="option"], label.btn');
		const small: string[] = [];
		for (const el of controls) {
			if (el.closest('[inert], [hidden], .visually-hidden') || el.classList.contains('visually-hidden')) continue;
			const box = el.getBoundingClientRect();
			if (!box.width || !box.height) continue;
			const style = getComputedStyle(el);
			if (style.visibility === 'hidden' || style.display === 'none') continue;
			// Links inside running text are exempt (WCAG 2.5.8, "inline").
			if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
			if (box.width < 43.5 || box.height < 43.5) small.push(`${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? el.tagName} (${Math.round(box.width)}×${Math.round(box.height)})`);
		}
		return small;
	});
}

test('touch targets are at least 44 px on a phone', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'a phone');
	await openGallery(page, net);
	expect(await smallTargets(page)).toEqual([]);

	const sheet = await organise(page);
	await sheet.getByRole('button', { name: 'Tiles on Home' }).click();
	expect(await smallTargets(page, 'dialog[open]')).toEqual([]);
});

test('account suggestions are at least 44 px on a phone', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'iphone', 'a phone');
	void net;
	await page.goto('/');
	await page.getByRole('combobox', { name: 'Your handle' }).pressSequentially('al');
	await expect(page.getByRole('option').first()).toBeVisible();
	expect(await smallTargets(page, 'form.signin')).toEqual([]);
});

test('touch targets are at least 44 px in edit mode on a wide screen (a tablet)', async ({ page, net }, info) => {
	test.skip(info.project.name !== 'desktop', 'a wide screen');
	await openGallery(page, net);
	expect(await smallTargets(page)).toEqual([]);
	await page.getByRole('button', { name: 'Edit' }).click();
	await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
	expect(await smallTargets(page)).toEqual([]);
});
