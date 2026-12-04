import { expect, test } from './support/fixtures';
import { ALICE } from './support/network';
import { useTestSession } from './support/test-session';

test('settings: choose a theme, kept for the next visit, and sign out', async ({ page, net }) => {
	void net;
	await useTestSession(page, ALICE);
	await page.goto('/');
	const settings = page.getByRole('button', { name: 'Settings for @alice.test' });
	await expect(settings).toHaveAttribute('aria-haspopup', 'menu');

	await settings.click();
	const menu = page.getByRole('menu', { name: 'Settings' });
	await expect(menu.getByRole('menuitemradio')).toHaveText(['Match system', 'Light', 'Dark']);
	await expect(menu.getByRole('menuitemradio', { name: 'Match system' })).toHaveAttribute('aria-checked', 'true');
	await expect(menu.getByRole('menuitemradio', { name: 'Match system' })).toBeFocused();

	// By keyboard: down twice to Dark.
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(menu).toBeHidden();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(settings).toBeFocused();

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await settings.click();
	await expect(menu.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');

	await menu.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page.getByLabel('Your handle')).toBeVisible();
});

test('settings when signed out: themes only', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const menu = page.getByRole('menu', { name: 'Settings' });
	await expect(menu.getByRole('menuitemradio')).toHaveCount(3);
	await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
});
