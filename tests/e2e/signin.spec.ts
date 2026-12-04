import { expect, test } from './support/fixtures';
import { ALICE } from './support/network';
import { useTestSession } from './support/test-session';

test('invalid handle shows an error', async ({ page, net }) => {
	void net;
	await page.goto('/');
	await page.getByLabel('Your handle').fill('nobody.test');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('We couldn’t find that handle.');
	await expect(page).toHaveURL(/\/$/);
});

test('an empty handle asks for one', async ({ page, net }) => {
	void net;
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('Enter your handle to sign in.');
});

test('test session shows signed-in state', async ({ page, net }) => {
	void net;
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('account-handle')).toHaveText('@alice.test');
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page.getByLabel('Your handle')).toBeVisible();
});
