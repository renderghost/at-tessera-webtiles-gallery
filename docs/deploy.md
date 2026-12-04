# Deploying Tessera

Tessera is a static site. Vercel builds and hosts it; Cloudflare holds the DNS for `renderg.host`. Production lives at `https://tessera.renderg.host`.

## 1. Create the Vercel project

1. In Vercel, **Add New… → Project** and import this repository.
2. Settings: leave the build settings as Vercel shows them. `vercel.json` overrides them: no framework preset, build with `npm run build`, serve the `build` folder. (Vercel can't detect SvelteKit 3, whose config lives in `vite.config.ts`. Without these overrides it falls back to "Other" and fails with "No Output Directory named 'public' found".) Set **Node.js version** to 22.x or later.
3. Environment variables: none are needed. Every setting defaults to production values (see the README's Configuration table). Never set `PUBLIC_E2E` here.
4. Deploy. The first deployment gets a `*.vercel.app` address; check it loads before adding the domain.

`vercel.json` already sets the SPA fallback (every path serves `index.html`), the security headers, long-lived caching for `/_app/immutable/*`, and `no-cache` for `/service-worker.js` so new versions reach people promptly.

### Preview deployments

Preview builds also use `https://tessera.renderg.host` as their site URL, so their OAuth client and redirect point at production. Signing in from a preview address therefore fails: your PDS sends you back to production, which doesn't hold the preview's sign-in state. Public galleries and the directory work on previews without signing in.

To sign in on a preview, set `PUBLIC_SITE_URL` to a stable preview address (such as the branch's `*.vercel.app` alias) for the Preview environment, then redeploy. The build then emits client metadata that matches that address.

## 2. Add the domain

1. In the Vercel project, **Settings → Domains → Add** `tessera.renderg.host`.
2. Vercel shows the DNS record it expects. For a subdomain it is a CNAME to `cname.vercel-dns.com`.

## 3. Point Cloudflare at Vercel

In the Cloudflare dashboard for `renderg.host`, **DNS → Records → Add record**:

| Type | Name | Target | Proxy status | TTL |
| --- | --- | --- | --- | --- |
| CNAME | `tessera` | `cname.vercel-dns.com` | **DNS only** (grey cloud) | Auto |

Keep the record **DNS only**. With Cloudflare's proxy on, Vercel can't issue the TLS certificate, and the two CDNs fight over caching and headers.

Within a few minutes Vercel's Domains page shows the domain as valid and issues a certificate. Then check:

- `https://tessera.renderg.host` loads, and so does a deep link such as `https://tessera.renderg.host/directory` (a 404 there means the single-page fallback isn't working, and sign-in will fail at `/oauth/callback`).
- `https://tessera.renderg.host/oauth-client-metadata.json` returns JSON whose `client_id` is that same URL.
- Signing in takes you to your PDS and back.

## 4. After the first deploy

Run [`spike-checklist.md`](spike-checklist.md) against `https://tessera.renderg.host/spike` on an iPhone, an iPad and a Mac. It covers what the automated tests can't: taps inside scaled tiles, hardware keyboards, and sign-in from the installed app.

## Optional: publish the lexicons

Tessera works without this. Publishing lets other software look up the `host.renderg.tessera.*` schemas from the network.

1. Publish each schema in `src/lib/gallery/lexicons/` as a `com.atproto.lexicon.schema` record in your own repository, using the NSID as the record key (for example, `host.renderg.tessera.gallery`).
2. In Cloudflare, add a TXT record that points the namespace at your DID:

| Type | Name | Content |
| --- | --- | --- |
| TXT | `_lexicon.tessera` | `did=did:plc:…` (your DID) |

That creates `_lexicon.tessera.renderg.host`, the authority domain for `host.renderg.tessera.*`.

## Changing the tile loading server

Tiles run from `load.webtil.es`. To use another loading server, set `PUBLIC_LOAD_DOMAIN` in Vercel (for example, `load.example.com`) and redeploy. The same value sets the Content Security Policy's `frame-src`, so nothing else needs to change.
