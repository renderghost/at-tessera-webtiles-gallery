import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, publishTile, seedGallery, serveDirectory, tileFrame } from './support/tiles';

const HOME = '3home00000001';
const PAGE = 'host.renderg.tessera.page';
const TILE = 'ing.dasl.masl';
const HELLO = fileURLToPath(new URL('../fixtures/hello.tile', import.meta.url));

type Masl = { name: string; prev?: { $link: string }; resources: Record<string, { src: { ref: { $link: string } } }> };
const pageUris = (net: MockAtNetwork) => (net.record(ALICE.did, PAGE, HOME)?.value as { tiles: { uri: string }[] }).tiles.map((t) => t.uri);
const count = (net: MockAtNetwork, method: string) => net.calls.filter((c) => c.method === method).length;
const tilesOf = (net: MockAtNetwork) =>
	net.calls
		.filter((c) => c.method === 'com.atproto.repo.putRecord' && (c.body as { collection: string }).collection === TILE)
		.map((c) => c.body as { rkey: string; record: { cid: string; tile: Masl } });

async function openUpload(page: Page, net: MockAtNetwork) {
	serveDirectory(net, []);
	await useTestSession(page, ALICE);
	await page.goto('/directory');
	const sheet = page.getByRole('dialog', { name: 'Add tiles' });
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: 'Upload .tile' }).click();
	const form = page.getByRole('dialog', { name: 'Upload a .tile' });
	await expect(form).toBeVisible();
	return form;
}

test('upload, confirm, publishes and adds', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [counter] }]);
	const form = await openUpload(page, net);

	await form.getByLabel('Choose a .tile file').setInputFiles(HELLO);
	// The review: what's in the file, and a preview run from its own bytes.
	await expect(form.getByRole('heading', { name: 'Hello' })).toBeVisible();
	await expect(form).toContainText('Says hello.');
	await expect(form).toContainText('400 × 300');
	await expect(form).toContainText('4 files');
	await expect(form.getByTestId('upload-preview')).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
	await expect(form.getByText('You’ve published this tile before')).toHaveCount(0);

	await form.getByRole('button', { name: 'Publish…' }).click();
	const confirm = page.getByRole('dialog', { name: `Publish ‘Hello’ publicly to @${ALICE.handle}?` });
	await expect(confirm).toContainText('Anyone will be able to see and run it, and it will be listed on appmosphe.re.');
	const indexed = page.waitForRequest((r) => r.url() === 'https://appmosphe.re/api/index' && r.method() === 'POST');
	await confirm.getByRole('button', { name: 'Publish' }).click();

	// Published: one upload per distinct file, one record, and it's asked to be listed.
	expect((await indexed).postDataJSON()).toEqual({ actor: ALICE.did });
	await expect.poll(() => tilesOf(net)).toHaveLength(1);
	expect(count(net, 'com.atproto.repo.uploadBlob')).toBe(3);
	const [written] = tilesOf(net);
	expect(written.record.tile.name).toBe('Hello');
	expect(written.record.tile.prev).toBeUndefined();

	// Added to the end of the page, and shown.
	const uri = `at://${ALICE.did}/${TILE}/${written.rkey}`;
	await expect.poll(() => pageUris(net)).toEqual([counter, uri]);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
	await expect(page.locator('[data-testid="slot"][data-slot="1"]')).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
});

test('cancel at confirmation writes nothing', async ({ page, net }) => {
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [] }]);
	const form = await openUpload(page, net);
	const picker = form.getByLabel('Choose a .tile file');

	// Not a tile: said so, and nothing to publish.
	await picker.setInputFiles({ name: 'notes.tile', mimeType: 'application/octet-stream', buffer: Buffer.from('<p>just some html</p>') });
	await expect(form.getByRole('alert')).toHaveText('That isn’t a .tile file.');

	await picker.setInputFiles(HELLO);
	await form.getByRole('button', { name: 'Publish…' }).click();
	const confirm = page.getByRole('dialog', { name: /^Publish ‘Hello’ publicly/ });
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(confirm).toBeHidden();

	await page.waitForTimeout(300);
	expect(count(net, 'com.atproto.repo.uploadBlob')).toBe(0);
	expect(tilesOf(net)).toHaveLength(0);
	// Still reviewing, back on the button that asked.
	await expect(form.getByRole('button', { name: 'Publish…' })).toBeFocused();
});

test('re-upload offers update', async ({ page, net }) => {
	// The DRISL CID of the earlier version's tile: what an update names as its prev.
	const old = 'bafyreigmj7wv7tcslavrwybvxf2bwn27i7igjkwilmp4tvj5kxd7pprm4m';
	net.seed(ALICE.did, TILE, '3hello0000001', { $type: TILE, cid: old, tile: { name: 'Hello', resources: {} }, createdAt: '2026-11-01T00:00:00.000Z' });
	const hello = `at://${ALICE.did}/${TILE}/3hello0000001`;
	const counter = await publishTile(net, BOB, COUNTER);
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [counter, hello] }]);
	const form = await openUpload(page, net);

	await form.getByLabel('Choose a .tile file').setInputFiles(HELLO);
	const choice = form.getByRole('group', { name: 'You’ve published this tile before' });
	await expect(choice).toBeVisible();
	await expect(choice.getByRole('radio', { name: /Update it/ })).toBeChecked();

	await form.getByRole('button', { name: 'Publish…' }).click();
	await page.getByRole('dialog', { name: /^Publish ‘Hello’ publicly/ }).getByRole('button', { name: 'Publish' }).click();

	// The same record, now naming the version it replaces.
	await expect.poll(() => tilesOf(net)).toHaveLength(1);
	const [written] = tilesOf(net);
	expect(written.rkey).toBe('3hello0000001');
	expect(written.record.tile.prev).toEqual({ $link: old });

	// Already in the gallery: nothing added, it's shown instead.
	await expect(page.getByRole('dialog')).toHaveCount(0);
	expect(pageUris(net)).toEqual([counter, hello]);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
});

test('an update you publish runs at once, not the version it replaced', async ({ page, net }) => {
	const counter = await publishTile(net, BOB, COUNTER);
	const hello = await publishTile(net, ALICE, { rkey: '3hello0000001', name: 'Hello', html: '<!doctype html><title>Hello</title><h1 id="old">Old hello</h1>' });
	// A record's cid is the DRISL CID of its tile: give this one a well-formed one, as Tessera would.
	(net.record(ALICE.did, TILE, '3hello0000001')!.value as { cid: string }).cid = 'bafyreigmj7wv7tcslavrwybvxf2bwn27i7igjkwilmp4tvj5kxd7pprm4m';
	seedGallery(net, ALICE, [{ rkey: HOME, name: 'Home', tiles: [counter, hello] }]);
	serveDirectory(net, []);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.getByTestId('stage')).toBeVisible();

	// The old version is running.
	await page.keyboard.press('ArrowRight');
	await tileFrame(page, '#old');

	await page.keyboard.press('End');
	await page.getByTestId('plus-card').click();
	await page.getByRole('dialog', { name: 'Add tiles' }).getByRole('button', { name: 'Upload .tile' }).click();
	const form = page.getByRole('dialog', { name: 'Upload a .tile' });
	await form.getByLabel('Choose a .tile file').setInputFiles(HELLO);
	await expect(form.getByRole('radio', { name: /Update it/ })).toBeChecked();
	await form.getByRole('button', { name: 'Publish…' }).click();
	await page.getByRole('dialog', { name: /^Publish ‘Hello’ publicly/ }).getByRole('button', { name: 'Publish' }).click();

	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByTestId('stage')).toHaveAttribute('data-index', '1');
	const frame = await tileFrame(page, '#hello');
	await expect(frame.locator('#hello')).toHaveText('Hello from a .tile');
});
