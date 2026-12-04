# Tessera — design

*A browser and gallery for DASL web tiles on the AT Protocol.*
Served at `https://tessera.renderg.host`. Status: draft for approval, 4 December 2026.

Markers used below:
- **(decided)** — chosen by Barry during the requirements quiz.
- **(my call)** — filled in by the designer; open to override.
- **(assumed)** — round 1 of the quiz was skipped. These were stated as working assumptions and not contradicted, but never explicitly confirmed.

---

## 1. Intent

Web tiles are small, self-contained, sandboxed web apps and documents (spec: <https://dasl.ing/tiles.html>). On the AT Protocol, each one is an `ing.dasl.masl` record in its author's repo. About 700 tiles from about 130 accounts exist today. Tessera is an installable PWA that does four things:

1. Lets you browse every published tile.
2. Lets you collect tiles into **pages**, each a horizontal carousel of **tiles**.
3. Saves your pages to **your own PDS**, so you own them.
4. Lets you add tiles from the directory, by uploading a `.tile` file, or by pasting a link.

Hierarchy: **page → tile**. A page holds any number of tiles. Pages and tiles can each be renamed, given an emoji, reordered by drag and drop, and removed after a confirmation.

**Why (assumed):**
- Barry's personal tile home, built to portfolio standard and shown on renderg.host.
- Any AT user can sign in and keep their own gallery, but there is no onboarding funnel or growth work.

**Brand (decided):** inspired by Television (<https://television.run>) but with its own identity. Take the mood: paper-and-ink palette, heavy display serif with a plain sans, soft rounded cards, and a centred carousel with neighbours peeking in. Do not take its name, logo, colour bars or licensed fonts.

## 2. Goals, non-goals, anti-goals

### Goals
- **G1.** A fluid, stable, keyboard- and touch-friendly carousel of live tiles.
- **G2.** Pages and tiles, with their order, names and emoji, round-trip through the user's PDS.
- **G3.** A tile directory with search, category filters, sorting and live preview.
- **G4.** Adding tiles three ways: from the directory, by uploading a `.tile` file, or by link.
- **G5.** Installable on Mac, iPhone and iPad. The app shell and gallery still work offline.
- **G6.** Anyone's gallery is viewable read-only at `/@handle`, without signing in.

### Non-goals for v1 (decided)
- Creating or editing tiles. The only exception is uploading finished `.tile` files.
- Social features: likes, comments, follows, feeds.
- Shared or collaborative pages.
- Analytics or telemetry of any kind.
- Backlinks, such as "in N galleries" or "galleries featuring this tile". Not needed for v1, but the data model must not preclude them.

### Anti-goals (my call): failure even if it "works"
- **A1.** A running tile reloads, and loses its state, because the user reordered tiles or switched page and came back within the live window (§6.4).
- **A2.** Tile content runs on any `renderg.host` origin. Tiles would share the site's cookies and saved passwords.
- **A3.** Something becomes public without the user being told first. In practice:
  - A tile is published (`ing.dasl.masl`) only after an explicit confirmation.
  - The first gallery write gets a one-time confirmation that the gallery is public (§5.1).
  - Later edits save immediately.
- **A4.** The carousel stutters, jumps or reflows neighbours while you swipe.
- **A5.** Tessera follows a link a tile asks it to open without the user seeing the address.

## 3. Constraints (facts found during research)

1. **Tile runtime.** Tiles must run on a fresh, isolated origin, using `@dasl/tile-loader` (the "mothership" in our page) plus a loading server (`@dasl/tile-server`).
   - The public server `load.webtil.es` is the loader's default. appmosphe.re uses it.
   - A self-hosted server needs its own registrable domain, wildcard DNS and wildcard TLS. It must not be a `renderg.host` subdomain.
2. **Tiles reload when moved.** An iframe moved in the DOM reloads. `Element.moveBefore` is not available in Safari, so live tile frames must never be re-parented or reordered in the DOM.
3. **Input inside a tile stays there.** Pointer, wheel and keyboard events inside a tile's iframe go to the tile, never to Tessera. The parent page cannot see them; this includes Esc.
4. **Tile storage is wiped.** Each tile load gets a fresh origin, emptied when the tile is closed. A tile's in-memory and local state survives only while its frame stays alive. Named, persistent origins need a self-hosted loading server.
5. **Browser support** (loader requirement): Safari 17.4+, Chrome 119+, Firefox 121+.
6. **Tiles cannot run offline.** Each load needs the loading server to mint an origin.
7. **AT data is public.** Everything in a repo is readable by anyone. Galleries are therefore public; this is embraced as a feature (G6).
8. **appmosphe.re API** (<https://appmosphe.re/developers>). Open JSON, CORS `*`, no auth:
   - `GET /api/feed?cursor&limit` — every tile, newest first.
   - `GET /api/tiles?page=N&category=…` — the `category` filter works.
   - `GET /api/search?q=…`
   - `GET /api/tiles/:actor/:rkey` — includes the full record.
   - `GET /api/authors/:actor`
   - `GET /api/stats`
   - `POST /api/index {"actor": did}` — prompt re-indexing after publishing.

   Items include `likeCount`, `categories`, icon and screenshot URLs, `sizing` and `manifestCid`. Sorting by likes is not documented as a server parameter.
9. **Decentralised discovery fallback.** Ask the relay with `com.atproto.sync.listReposByCollection?collection=ing.dasl.masl`, then call `com.atproto.repo.listRecords` on each PDS.
10. **renderg.host setup.** It is Barry's AT handle (`did:plc:s2rczyxit2v5vzedxqs326ri`), hosted on Vercel, with DNS on Cloudflare. NSIDs under `host.renderg.tessera.*` are therefore under Barry's authority.
11. **Tile protocols Tessera must host** (`/.well-known/web-tiles/…`, provided by the loader):
    - **size** (tp-size): needed.
    - **link** (tp-link): needed.
    - **data** (tp-data): not used in v1.
    - **store.js** (tp-editable): a stub spec; ignore.

## 4. Approaches considered

### 4.1 Carousel engine (decided: custom motion stage)

| Approach | Trade-off |
|---|---|
| **Custom motion stage** ✅ | All tiles are absolutely positioned in fixed layers. Our gesture code animates their transforms. Live frames are never moved in the DOM, so state survives (A1). This gives full control of easing, stable 90% neighbours and gutter-only gestures, and lets a recently visited tile show its real state as a neighbour. **Cost:** we write the momentum, rubber-banding and trackpad-wheel handling ourselves. |
| Native scroll-snap | The browser provides momentum and trackpad support, with less code. But 90% scaling needs scroll-linked effects that are unreliable in Safari, reordering risks re-parenting live frames, and the easing is the browser's. |
| Scrolling strip + live overlay | Native scrolling for previews, with live frames in a fixed overlay. State survives, but the live tile visibly swaps to its screenshot whenever a swipe starts. |

### 4.2 Other forks (all decided)

| Fork | Chosen | Alternatives rejected |
|---|---|---|
| Directory source | appmosphe.re API, falling back to relay + PDS crawl | appmosphe.re only (fragile); crawl only (no search, slow first load) |
| Tile loading domain | Public `load.webtil.es` | Self-host from day one (another domain, wildcard TLS, ops) |
| Stack | SvelteKit (static adapter) + TypeScript | React + Vite (heavier runtime); Lit (more hand-rolled plumbing) |
| Data model | One record per page, plus a gallery record holding page order | Single gallery record (whole-record rewrites); a record per tile entry (more writes, fractional ordering) |

## 5. Product decisions

### 5.1 Who can do what
- **Signed out (decided):**
  - browse the directory and try tiles live
  - view anyone's gallery read-only at `/@handle`
  - sign in to create a gallery.
- **Signed in:** everything, on your own gallery.
- **First run (decided):** an empty page called "Home" with the big `+` card and a one-line hint. Nothing is written to the repo until the first tile is added.
- **First write:** a one-time confirmation reads "Your gallery is public at tessera.renderg.host/@you. Anyone can see your pages." Accepting creates the page and gallery records. Edits after that save immediately, with no confirmation. **(my call)**
- **Devices (assumed):** the Mac (installed PWA) is primary, then iPhone and iPad. Other browsers are best-effort, above the loader's minimum versions.

### 5.2 Pages
- Navigation: an **emoji rail** on the left on Mac and iPad, which becomes a **bottom bar** on iPhone. ↑/↓ keys and vertical swipes on the gutters move between pages. **(decided)**
- The last rail item is `+`, which creates a new page. **(my call)**
- Each page has a name (max 64 graphemes) and an optional emoji, a single grapheme. A page without an emoji shows its initial in the rail. **(my call)**
- Deleting a page shows a confirmation naming the page and its tile count: "Delete 'Games' and its 7 tiles?".
- Deleting the last page leaves an unsaved empty "Home", as on first run. **(my call)**

### 5.3 Tiles on a page
- **Labels (decided):**
  - Mac and iPad: a **tab strip** across the top (emoji or icon, then name), current tab highlighted.
  - iPhone: **dots**, plus the current tile's name.
- **Name:** the tile's manifest `name`, unless the user has renamed it. A rename is a label stored in the gallery; the author's record is never changed.
- **Emoji (decided):** an optional override. While set, it replaces the tile's own icon in tabs and cards. Clearing it restores the icon. Tiles without an icon and without an emoji show a neutral glyph.
- **Removing a tile:** a confirmation, "Remove 'Minesweeper' from Games?". This only removes it from the gallery and **never deletes** the published `ing.dasl.masl` record, even one the user uploaded. **(my call)**
- **Move to page…:** available from the context menu and the Organise sheet. **(my call)**
- **Duplicates (my call):** a tile can be on several pages, but only once per page.
  - Adding a tile that's already on the current page turns the button into **Go to it**.
  - Moving a tile to a page that already has it is blocked, with a message.
  - Copies of the same tile on different pages run in separate frames, with separate state.
  - Each entry has its own stable `id` (§7), so the rule could be relaxed later without migrating records.

### 5.4 Editing affordances (all four decided)
1. **Inline.**
   - Drag tabs or rail items to reorder. On touch this needs a long-press.
   - Double-click, or long-press then Rename, to edit inline.
   - Right-click or long-press opens a context menu: Rename, Emoji, Move to page…, Remove.
2. **Edit mode toggle.** Shows drag handles, inline name fields and remove buttons on every tab and rail item.
3. **Organise sheet.** A list of all pages, each expandable to its tiles, with drag handles and per-row actions. It's the fully accessible path for everything, and the best one on small phones.
4. **Keyboard.** ⌥←/→ moves the current tile, and ⌥↑/↓ moves the current page. Every reorder is announced through a live region.

- **Emoji picker (my call):** a small built-in picker, because browsers can't reliably open the OS emoji picker on demand. It has search and recents, and lazy-loads its emoji data.

### 5.5 Adding tiles
The `+` card is a large portrait card, always the last slot on a page. Activating it opens the **directory** as a full-screen sheet with two secondary actions: **Upload .tile** and **Add from link**. Each opens its own form (decided). New tiles go to the end of the current page. **(my call)**

**Directory (decided):**
- **Search:** by name, description and author.
- **Category filters:** chips.
- **Sort:** newest or most liked.
- **Live preview:** run the tile before adding it. Preview frames are throwaway frames inside the directory sheet: state from a preview does not carry over to the carousel after "Add & open". **(my call)**
- **Two buttons per tile:**
  - **Add** keeps the sheet open, and the card shows a tick.
  - **Add & open** closes the sheet and glides to the new tile.
- Cards show:
  - the screenshot, or the icon on the tile's `background_color`
  - name, author handle and avatar
  - categories and like count
  - "On Games, Work", listing the pages it's already on. **(my call)**
- Tapping the author filters by author. **(my call)**

**Add from link (decided).** Accepted forms, detected as you paste:
- `at://<handle-or-did>/ing.dasl.masl/<rkey>`
- `https://appmosphe.re/@<handle>/<rkey>`
- `@<handle>/<rkey>`

The form resolves the link and shows the tile card with Add and Add & open. Invalid or unresolvable links get a specific error message. Plain web links to `.tile` files are **not** accepted.

**Upload .tile (decided: `.tile` files only).**
1. Pick a file. It is parsed in the browser with `@dasl/tile-car-reader`, and every block is verified against its CID.
2. A review screen shows name, icon, description, sizing, file count and total size, plus a live preview from memory (`@dasl/tile-loader/memory`).
3. **Duplicate check:**
   - The manifest's `prev` matches the `cid` of one of your existing records, or
   - You already have a tile with the same `name`.

   If either is true, offer to **update that tile** instead of creating a new one. Updating keeps its record key and sets `prev`. **(my call)**
4. **Explicit confirmation:** "Publish 'X' publicly to @you? Anyone will be able to see and run it, and it will be listed on appmosphe.re." **(A3)**
5. Publish, with per-file progress:
   - compute the CIDs
   - call `uploadBlob` for each file as `application/octet-stream`
   - check each result with `verifyUploadedBlob`
   - build the manifest with the returned blob refs
   - compute the DRISL `cid`
   - call `putRecord` on `ing.dasl.masl`.
6. `POST https://appmosphe.re/api/index` with `{"actor": did}`, so the tile is listed within seconds. **(my call)**
7. Add the tile to the end of the current page. If this was an update to a tile already in the gallery, add nothing; go to the tile instead.

If any blob upload fails, no record is written; the PDS garbage-collects orphan blobs. Surface the PDS's size-limit errors per file.

### 5.6 Updates to tiles (decided: follow latest)
- Always load the author's current record.
- Tessera stores the last-seen `manifestCid` per tile **locally**, per device.
- When it changes, the tab shows a subtle "updated" dot once. On a new device, the first sighting is silent.

If a referenced record no longer exists, the slot shows "This tile is no longer available" and a Remove button.

### 5.7 Links out of tiles (decided)
- Every link request (tp-link) opens a small sheet under the tile showing the **full URL**, with Open, Copy and Dismiss.
- Requests where the loader reports `activated: false` are refused silently, as the loader advises.
- Opened links get no opener and no referrer.

## 6. Carousel and stage design

### 6.1 Layout (decided: match the current tile's height)

Barry's words: "Neighbours are drawn at 90% of the current tile's height, keeping their own proportions. Objects lined up along a vertical centre point. The height of the current tile is always consistent so that we have stability. Tiles of different sizes and proportions are scaled to this. Ultra wide and ultra tall tiles … must fit in this safe zone."

**Safe zone.** The stage area is the viewport minus:
- the rail or bottom bar
- the tab strip, or the dots-and-name bar
- a minimum peek gutter on each side, so neighbours always show: about 6% of the width (at least 48 px) on desktop, about 20 px on iPhone. **(my call)**

What remains is the safe zone, **W** wide and **H** tall.

**Stage zoom.** Every tile on a screen is drawn at one zoom, **z = H ÷ 800**, kept between 1 and 1.5. On a stage about 800 px tall, tiles show at the size their authors designed them for; taller stages zoom every tile up together. Text and controls are then the same size from tile to tile. **(Barry's call, 4 Dec: consistency between tiles. Replaces per-tile scaling, which drew a small fixed tile at 2.3× and a tall one at 0.6×.)** **Held at 1 for now:** the tile loader measures a frame as drawn, zoom included, so above 1 it takes every settle for a resize, guards the tile against clicks and tells it its size on screen (found in review, 4 Dec). The cap goes back to 1.5 once the loader measures the frame's own size.

**Box rule.** Every tile's box is **H** tall, whatever its shape: only widths differ. The width is the tile's own width at the zoom (§6.3), at most **W**. A tile is drawn below the zoom only when it is wider than W at the zoom; it is then scaled to fit W.

**Inside the box:**
- A tile that can resize fills its box at the zoom.
- A fixed-size tile shorter than the box sits centred in it, between bands of its own background colour.
- A tile taller than the box scrolls inside it, at the zoom. Tessera does the scrolling, because such a tile fixes its own height and must not be squashed below it.

**Neighbours.** Each neighbour is drawn at **0.9 × its own box**: 0.9 × H tall, at its own width. Neighbours are slightly dimmed.

**Alignment and spacing.**
- Every tile is vertically centred on the **same horizontal centre line**.
- Adjacent boxes are separated by a fixed gap: about 24 px on desktop and 12 px on iPhone. **(my call)**
- Positions are computed outwards from the current tile, so how much of a neighbour peeks depends on the widths involved.
- Tiles beyond the neighbours sit off-screen, but the next two on each side render as previews, so flicks look continuous.

**In motion.** As a tile travels from a neighbour position to the centre, its scale interpolates continuously from 0.9 to 1, and positions recompute every frame so the gaps stay constant.

**Stability.** The height never jumps. Only widths differ between tiles, and they change smoothly as you move.

**The `+` card** follows the same rules, with a fixed portrait aspect of 3:4. **(my call)**

### 6.2 Moving between tiles (decided: live centre, swipe gutters)
- The centre tile is live and receives touch and clicks directly.
- **Touch and pen:**
  - Horizontal drags on the gutters, neighbour slots or tab strip track the finger one-to-one.
  - On release, velocity and distance pick the destination: the next slot, or a flick that spans several.
  - At the ends the motion rubber-bands. The `+` card is the last slot.
  - Vertical drags on the gutters change page.
  - On iPhone the side gutters are narrow, so the **dots-and-name bar** under the tile (full width, at least 56 px tall) is the main swipe zone, along with the neighbours' peeking edges. **(my call)**
- **Trackpad:** horizontal `wheel` deltas over non-tile areas accumulate and snap at the end of the gesture. Vertical wheel deltas over the rail change page.
- **Tap or click** a neighbour slot, or a tab, to go to it.
- **Keyboard,** when focus is in Tessera rather than inside a tile:
  - ←/→ moves between tiles, and ↑/↓ between pages
  - Home/End jumps to the first or last tile
  - Enter focuses the current tile.
- **Correction to an earlier proposal:** Tessera cannot detect Esc inside a tile (constraint 3). Focus leaves a tile when you:
  - click or tap anywhere outside it, or
  - press Tab past its last control.

  When a tile has focus, a small indicator shows "Keys go to the tile — click outside to navigate". It appears when the window loses focus to the tile's frame. **(my call)**
- **Motion (my call):**
  - Settle with an ease-out of about 350 ms, for example `cubic-bezier(0.22, 1, 0.36, 1)`, or an equivalent critically damped spring. Drags track 1:1.
  - Page changes slide vertically with the same curve.
  - Under `prefers-reduced-motion`, slides become a 150 ms cross-fade.
  - Animate transforms and opacity only.

### 6.3 Fitting a tile (decided: size protocol, then scale to the box)

**Where a tile's aspect ratio comes from,** in order of preference, for the width a tile that can resize is offered: **(my call)**
1. The manifest's `sizing.width` and `sizing.height`.
2. The `sizes` of its first screenshot.
3. Otherwise, the safe zone's own aspect ratio (W:H). Tiles that declare no shape fill the safe zone and reflow.

**Size protocol:**
- Use `tileSize(tile, frame, { width: 'tile', limits, apply })` from `@dasl/tile-loader/size`. Tessera supplies `apply` and sizes the box itself.
- Offer the tile its box in its own pixels, `(min(H·a, W) ÷ z, H ÷ z)`, clamped to the tile's declared min/max range. Fixed dimensions stay as declared. Never offer less than the declared minimum. The loader lets the context's limits win, and a tile must not be squashed below its minimum.
- Tiles with a range therefore usually reflow to fill their box exactly, at the zoom.
- If a running tile settles at another width, its box (and the neighbours' positions) animate to the new layout. The height stays H.

**Scaling:**
- The frame is scaled uniformly with a CSS transform by the stage zoom: `scale = min(z, W ÷ w)` for a frame `w` wide.
- Browsers redraw HTML and text sharply at any scale; bitmaps inside a tile may soften a little at zooms above 1.

**Content-height tiles.** Tiles with `fit: "height"` take their aspect ratio from their declared width and height, not from their content height. The frame is capped at the box height and the content scrolls inside, so a long article never shrinks to an unreadable sliver.

**If the M1 spike finds scaled iframes mishandle input:** run frames at 1:1 inside their box instead. Offer the exact box size; tiles that can't take it are letterboxed and scroll.

### 6.4 Live frames, previews and the pool (decided: keep last 3 alive)
- **One persistent frame layer** holds every live tile iframe for the whole session. Frames are only ever transformed, shown or hidden, never re-parented or reordered in the DOM (A1).
- **The pool:**
  - Up to **3** frames are alive across all pages: the current tile plus the two most recently visited.
  - When a fourth is needed, the least recently used is closed with `tile.close()`.
  - Reordering tiles or pages never closes a frame.
- **Slots that aren't current:**
  - A neighbour slot with a live frame shows that frame at 0.9 scale, under a transparent shield, so taps go to Tessera and not the tile.
  - Other slots show a **static preview**: the first screenshot with the closest aspect ratio, drawn where the running tile will be (between the same bands), otherwise an icon card on the tile's `background_color`/`theme_color` with its name.
- **Starting a tile:** a tile starts when it settles in the centre. The preview stays up until the loader's `load` event, then cross-fades to the frame.
- **Error states,** shown in the slot with a recovery action:
  - `timeout`: retry
  - `version`: offer to reload Tessera, never automatically
  - `worker`: explain that cross-site storage is blocked
  - `unsupported`: name the minimum browser versions
  - `frame`: reload
  - `content`: the tile's files are unavailable
  - `stopped`: the tile tried to leave its frame; offer to restart it.

## 7. Data model (decided: record per page + gallery order)

The namespace is `host.renderg.tessera.*`. Optionally, the schemas can later be published as `com.atproto.lexicon.schema` records, with a `_lexicon.tessera.renderg.host` DNS TXT record pointing at Barry's DID. That step is not needed to work.

```
host.renderg.tessera.gallery   key: literal:self
{
  pages:     at-uri[]        // ordered; each an at:// URI of a page record in the same repo
  createdAt: datetime
  updatedAt: datetime
}

host.renderg.tessera.page      key: tid
{
  name:      string           // maxGraphemes 64
  emoji?:    string           // maxGraphemes 1
  tiles:     #tileRef[]       // ordered
  createdAt: datetime
  updatedAt: datetime
}

#tileRef
{
  id:      string             // stable per entry (e.g. a TID); used for reorder, rename, conflict reapply
  uri:     at-uri             // at://<did>/ing.dasl.masl/<rkey>  (DID, never handle)
  label?:  string             // rename override, maxGraphemes 64
  emoji?:  string             // icon override, maxGraphemes 1
  addedAt: datetime
}
```

- **Writes** use `com.atproto.repo.applyWrites`, so multi-record changes are atomic. For example, creating a page creates the page record and updates the gallery in one call.
- **Optimistic concurrency:** use `swapRecord` with the last-seen record CID. On conflict, refetch, reapply the user's intent once (insert, move, rename…), then retry. If that fails, reload and show "Changed on another device".
- **Repair on load:**
  - Page records missing from `gallery.pages` are appended at the end.
  - Gallery entries pointing at missing pages are dropped from the view; the record is fixed on the next write.
- Records are validated against the schema before rendering, including other people's public galleries. Anything invalid is skipped, not crashed on.
- **Backlink-ready:** tile URIs sit in a plain array field, which Constellation indexes. This leaves room for future backlink features.

## 8. AT Protocol integration
- **OAuth:** browser OAuth (DPoP, PKCE).
  - Client metadata at `https://tessera.renderg.host/oauth-client-metadata.json`; redirect to `/oauth/callback`.
  - Scopes: `atproto repo:host.renderg.tessera.gallery repo:host.renderg.tessera.page repo:ing.dasl.masl blob:*/*`.
  - Use a loopback client for local development.
  - Sign-in asks for a handle. Sign-out revokes the session.
  - **Public client, no server (decided).** Tessera is a browser-only "public" OAuth client. The AT OAuth spec limits such sessions, and each refresh token, to about **2 weeks**. Within that window, refresh is silent.
  - When the session ends, Tessera shows a calm "Sign in again" prompt that keeps your place. Edits made while signed out are blocked, not lost.
  - A confidential client (a small server holding a signing key) can be added later without touching anything but the sign-in module.
- **Reads:**
  - Your own gallery is read from your PDS.
  - Public galleries: resolve handle → DID → PDS, then `getRecord` for `gallery/self` and `listRecords` for pages. No auth.
- **Tiles:** loaded with `ATTileLoader`, by at:// URI with a DID.
- **Directory adapter:**
  - An interface with two implementations: appmosphe.re (primary) and the relay crawl (fallback when appmosphe.re errors or times out).
  - The fallback offers client-side search and filtering only, over the tiles it has fetched.
  - Directory data is cached in IndexedDB, stale-while-revalidate.

## 9. Routes (my call)
- `/` — signed in: your gallery, restoring the last page and tile. Signed out: a short intro with sign-in, plus the directory.
- `/@:handle` and `/@:handle/:pageRkey` — read-only public gallery, at a page.
- `/directory` — the directory sheet, deep-linkable.
- `/oauth/callback`

## 10. PWA and offline (decided: shell + gallery offline)
- **Service worker** (SvelteKit), with these caching rules:
  - precache the app shell
  - gallery records: network-first, falling back to cache
  - directory JSON: stale-while-revalidate
  - preview images: cache-first, bounded.
- **Offline:**
  - Pages, tabs and previews render.
  - The centre slot says "Connect to the internet to run tiles".
  - A banner explains, and editing controls are disabled.
- **Manifest:** `display: standalone`, icons including maskable and Apple touch icons, and theme colours for light and dark.
- **Install:** test on Mac Safari (Add to Dock), Mac Chrome, iOS and iPadOS Safari (Add to Home Screen).

## 11. Visual design
- **Themes (decided):** light (paper and ink) and dark (screen), following the system setting with a manual override.
- **Identity (my call, to refine):**
  - **Wordmark:** "Tessera" in a heavy, soft display serif. Suggested: Fraunces at weight 800–900 with the soft axis high (OFL).
  - **Body:** a plain humanist sans. Suggested: Hanken Grotesk (OFL).
  - **Mono:** IBM Plex Mono (OFL).
  - **Mark:** four tesserae in a 2×2 cluster, in glaze colours.
  - **Palette:**
    - paper `#EDEBE6` / ink `#121212`
    - cobalt glaze `#1E3FCF` (primary and focus)
    - terracotta `#C4553A` (destructive)
    - a muted grout grey for lines.

    Dark theme: ink background `#0E0E10`, raised cards, the same accents adjusted for AA contrast.
  - **Icons:** Phosphor (MIT).
  - **Cards and slots:** generous radius (about 16–20 px) and a soft shadow.
- **Not to copy:** Television's name, logo, colour-bar motif, sky wallpaper or Souvenir typeface.

## 12. Accessibility
- **Target:** WCAG 2.2 AA.
- **Carousel structure:**
  - The carousel is a region with `aria-roledescription="carousel"`. Each slot is a group with `aria-roledescription="slide"` and a label like "3 of 7: Minesweeper".
  - Tile iframes get `title` set to the tile's name.
  - Tabs follow the ARIA tablist pattern. The rail is a list of buttons, with `aria-current` on the current page.
- **Announcements:** navigation, reorders, adds and removals go through a polite live region.
- **Dialogs** use native `<dialog>`, focus-trapped, and return focus on close.
- **Targets and contrast:** touch targets of at least 44 px; visible focus everywhere; colour never the only signal.
- **Reduced motion:** honoured, as in §6.2.

## 13. Security
- **CSP for Tessera's own origin:**
  - `frame-src https://load.webtil.es`
  - `connect-src https:` (PDS hosts vary; also appmosphe.re, plc.directory, relays)
  - `img-src https: blob: data:`
  - `script-src 'self'`.
- **Untrusted text:** tile names, descriptions and labels, including from other users' galleries, are rendered as text only, never as HTML.
- **Tile messages:** the loader handles provenance (trust the sending window, not the payload). Tessera adds no protocol handlers beyond size and link.
- **Load domain:** one configuration value, so moving to a self-hosted loading server later is a one-line change.

## 14. Testing (decided: all four kinds)
- **Unit (Vitest):**
  - record schemas and validation
  - the `applyWrites` builders and the conflict and reapply logic
  - link parsing (all three forms)
  - ordering operations
  - the pool LRU
  - the fitting maths (§6.3)
  - directory adapters (with fixtures).
- **End-to-end (Playwright):**
  - Run on Chromium, WebKit and iPhone/iPad emulation.
  - The PDS, appmosphe.re and the relay are mocked by route interception.
  - Tiles run against a **local `@dasl/tile-server` on `*.localhost`**, for determinism.
  - Covers: carousel gestures and keys, tab and rail drag-and-drop, the Organise sheet, keyboard reordering, dialogs, the add flows and the upload flow.
- **Accessibility:** `@axe-core/playwright` on every screen and state, plus scripted keyboard-only paths.
- **Visual regression:** Playwright screenshots of key screens in light and dark, desktop and iPhone. Live tile content is masked.

## 15. Delivery (decided: staged)
- **M1: see tiles.**
  - Scaffold: SvelteKit static, PWA shell, Vercel deploy at `tessera.renderg.host`.
  - **Spike first (day one), in browser tabs and in installed apps (iOS and iPadOS standalone, Mac Safari Add to Dock, Mac Chrome).** Confirm that:
    1. tiles from `load.webtil.es` run
    2. iframes scaled up and down with transforms take touch, pointer and keyboard input correctly
    3. the OAuth redirect completes. Standalone apps may hand the sign-in step to the browser, which keeps separate storage.

    **If anything fails, decide with Barry using the results (decided).** The options are:
    - self-host the loading server on a separate domain
    - show "Open in browser to run tiles" in installed apps
    - the 1:1 fallback in §6.3.
  - OAuth sign-in and sign-out.
  - Directory with search, filters, sort and preview.
  - **Add** to the current page. **(my call, so M1 has real data to view)**
  - The full carousel stage: gestures, keys, fitting, neighbours, pool, link sheet, error states.
- **M2: organise.**
  - Multiple pages.
  - Rename, emoji, reorder and remove for pages and tiles via all four affordances.
  - Move to page.
  - Conflict handling.
- **M3: complete.**
  - Upload `.tile`, add from link, public `/@handle` galleries.
  - Offline behaviour, "updated" dots.
  - Visual polish and themes, the full accessibility and visual-regression suites.

## 16. Left to the builder
- Component and module structure; state management within Svelte 5 runes.
- AT client libraries: `@atcute/*` or `@atproto/*`. Prefer the smaller and better-maintained; `@dasl/*` already uses `@atcute`.
- Exact gesture thresholds, spring and easing constants, and the trackpad end-of-gesture heuristic.
- Exact type scale, spacing, colour tokens and dark-theme values, within §11.
- The directory sort implementation: a server parameter if appmosphe.re exposes one, otherwise client-side over the cached feed.
- Cache sizes and eviction; IndexedDB schema.
- The emoji picker implementation and its data source.
- Vercel and Cloudflare DNS wiring (CNAME `tessera` → Vercel).

## 17. Risks
- **Third-party tile frames in installed PWAs.** Service workers in frames from other sites inside an installed PWA may behave differently, especially on iOS. Retired by the M1 spike, which also covers OAuth redirects and input on scaled iframes. Fallbacks are chosen with Barry after the spike (§15).
- **Two-week sign-in.** Users of the installed app will be asked to sign in again roughly every two weeks. Accepted for v1.
- **appmosphe.re API stability.** The API is undocumented and versionless. Mitigated by the adapter and the relay fallback.
- **Public loading server.** `load.webtil.es` availability and version churn (the `version` error) are outside our control. Mitigated by the single config value and clear error states.
- **Gesture conflicts.** Users may expect to swipe on the tile itself. Mitigated by visible gutters and neighbours, tab and dot navigation, and first-run hints.
