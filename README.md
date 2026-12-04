# Tessera

A gallery for [web tiles](https://webtil.es/): small, self-contained web apps published as [DASL](https://dasl.ing/) `ing.dasl.masl` records on AT Protocol servers.

Sign in with your Atmosphere account (Bluesky or any other PDS) and Tessera keeps your gallery in your own repository: pages of tiles, in the order you choose, each with a name and an emoji. Tiles run side by side in a horizontal row you move through by keyboard, swipe or the page tabs. The **+** card at the end opens the directory, where you can add tiles others have published, add one from a link, or upload a `.tile` file of your own.

Tessera is an installable, offline-capable web app. It runs at **[tessera.renderg.host](https://tessera.renderg.host)**.

## What lives where

| Thing | Where it is kept |
| --- | --- |
| Your gallery (pages, their order, names, emoji, tiles) | Your PDS, as `host.renderg.tessera.gallery` and `host.renderg.tessera.page` records |
| Tiles you upload | Your PDS, as `ing.dasl.masl` records and blobs |
| Theme, "updated" markers, cached pages | This device only |
| Tiles themselves | Run from the tile loading server (`load.webtil.es` by default), each on its own origin, in a sandboxed frame |

Tessera has no server of its own: it is a static site that talks to your PDS (with AT OAuth), to the network's identity services, to [appmosphe.re](https://appmosphe.re) for the directory, and to the tile loading server.

On the sign-in page, what you type in the handle field (from the second character, without the `@`) is sent to Bluesky's public AppView to suggest matching accounts. The suggestions are only a help: any handle typed in full signs in, suggested or not.

Anyone can see a gallery at `/@handle`, and a single page of it at `/@handle/page-key`, without signing in.

## Development

Needs Node 22 or later.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at `http://127.0.0.1:5173`. Use that address, not `localhost`: AT OAuth's loopback client only accepts `127.0.0.1`.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Static build into `build/` |
| `npm run preview` | Serves `build/` |
| `npm run check` | Type and Svelte checks; warnings fail |
| `npm test` | Unit and component tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright) |
| `npm run icons` | Regenerates the app icons in `static/icons/` |
| `npm run fixtures` | Rebuilds `tests/fixtures/hello.tile` from `tests/fixtures/hello/` |

### Configuration

Every setting has a production default. Override any of them at build time with an environment variable (in a `.env` file locally, or in the Vercel project's settings).

| Variable | Default | What it is |
| --- | --- | --- |
| `PUBLIC_SITE_URL` | `https://tessera.renderg.host` | The app's own origin. On `https`, the build emits `/oauth-client-metadata.json` and uses it as the OAuth client ID; on `http`, it uses the loopback client. |
| `PUBLIC_LOAD_DOMAIN` | `load.webtil.es` | The tile loading server. Also sets the CSP's `frame-src`. Moving to a self-hosted loading server is this one value. |
| `PUBLIC_APPMOSPHERE_URL` | `https://appmosphe.re` | The directory of published tiles |
| `PUBLIC_RELAY_URL` | `https://relay1.us-east.bsky.network` | Relay crawled for tiles when appmosphe.re is unavailable |
| `PUBLIC_PLC_URL` | `https://plc.directory` | DID PLC directory |
| `PUBLIC_DOH_URL` | `https://cloudflare-dns.com/dns-query` | DNS-over-HTTPS resolver for handles |
| `PUBLIC_TYPEAHEAD_URL` | `https://public.api.bsky.app` | Public AppView that suggests accounts as a handle is typed on sign-in |

`PUBLIC_E2E=1` is for test builds only: it replaces OAuth with a test session and keeps the service worker out of the way unless a test asks for it. Never set it on a deployment.

### Code map

- `src/lib/at/`: identity, OAuth, repository reads and writes
- `src/lib/gallery/`: the gallery model, its lexicons, validation, the store and its edits
- `src/lib/directory/`: the appmosphe.re directory, the relay fallback and links to tiles
- `src/lib/tiles/`: running tiles (frames, geometry, gestures, the stage controller), `.tile` parsing and publishing, "updated" markers
- `src/lib/ui/`: components
- `src/routes/`: `/` (your gallery, or the landing page), `/directory`, `/@handle[/page]`, `/oauth/callback`, and `/spike` (the device checklist page)
- `src/service-worker.ts`: the offline shell and caches

## Testing

```bash
npm test
```

```bash
npm run check
```

```bash
npm run e2e
```

The end-to-end suite builds the app with `PUBLIC_E2E=1`, serves it on port 4173, and starts a real tile loading server on `load.localhost:1503`. It runs on two projects, `desktop` and `iphone` (Chromium with an iPhone viewport). PDSes, the PLC directory and appmosphe.re are mocked in the browser (`tests/e2e/support/network.ts`), so the suite needs no network.

It includes accessibility audits with axe (WCAG 2.2 AA, light and dark), keyboard-only flows, a 44 px touch-target check, and screenshot comparisons. After a deliberate visual change, regenerate the screenshots and review them before committing:

```bash
npx playwright test visual --update-snapshots
```

Because the e2e run leaves a test build in `build/`, run `npm run build` again before previewing or deploying by hand.

Some things only real devices can answer: taps inside scaled tiles, keyboards on iPad, installed-app sign-in. [`docs/spike-checklist.md`](docs/spike-checklist.md) lists them; run it against `/spike` on each device.

## Deploying

Tessera deploys to Vercel as a static site, with DNS on Cloudflare. [`docs/deploy.md`](docs/deploy.md) has the steps.

## Lexicons

Tessera's records use the `host.renderg.tessera.*` namespace:

- [`host.renderg.tessera.gallery`](src/lib/gallery/lexicons/host.renderg.tessera.gallery.json): one per account (key `self`), the ordered list of page URIs
- [`host.renderg.tessera.page`](src/lib/gallery/lexicons/host.renderg.tessera.page.json): a page's name, emoji and ordered tiles

Tiles are standard `ing.dasl.masl` records, so tiles uploaded through Tessera work in any other tile host.

Publishing the schemas to the network is optional; [`docs/deploy.md`](docs/deploy.md#optional-publish-the-lexicons) covers it.
