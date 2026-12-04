/**
 * Builds the .tile files the tests upload, from the sources beside them, with the same writer
 * tile authors use. Run with `npm run fixtures`; the output is committed.
 */
import { fileURLToPath } from 'node:url';
import TileWriter from '@dasl/tile-writer';

/** @param {string} p */
const at = (p) => fileURLToPath(new URL(`../tests/fixtures/${p}`, import.meta.url));

const hello = new TileWriter({
	name: 'Hello',
	description: 'Says hello.',
	icons: [{ src: '/icon.svg', sizes: 'any' }],
	sizing: { width: 400, height: 300 },
	resources: {}
});
hello.addResource('/', { 'content-type': 'text/html' }, { path: at('hello/index.html') });
hello.addResource('/style.css', { 'content-type': 'text/css' }, { path: at('hello/style.css') });
// The same bytes again, under another path: one block in the file, one upload.
hello.addResource('/theme.css', { 'content-type': 'text/css' }, { path: at('hello/style.css') });
hello.addResource('/icon.svg', { 'content-type': 'image/svg+xml' }, { path: at('hello/icon.svg') });
await hello.write(at('hello.tile'));
console.log('wrote tests/fixtures/hello.tile');
