// @ts-nocheck — a plain Node script for Playwright's webServer.
// The tile loading server for end-to-end tests: load.localhost:1503, tile origins on *.localhost:1503.
import { createServer } from 'node:http';
import express from 'express';
import { createTileLoadingRouter, hardenServer } from '@dasl/tile-server';

const port = Number(process.env.TILE_PORT ?? 1503);
const app = express();
app.set('trust proxy', 'loopback');
app.use(createTileLoadingRouter('localhost'));
const server = createServer({ maxHeaderSize: 1024 * 1024 }, app);
server.listen(port, () => console.log(`Tile loading server on http://load.localhost:${port}/`));
hardenServer(server);
