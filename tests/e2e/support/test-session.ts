/** Signs a page in as a mock actor: test builds (PUBLIC_E2E=1) honour this key without OAuth. */
import type { Page } from '@playwright/test';
import type { MockActor } from './network';

export async function useTestSession(page: Page, actor: MockActor): Promise<void> {
	await page.addInitScript((did) => localStorage.setItem('tessera:test-session', did), actor.did);
}
