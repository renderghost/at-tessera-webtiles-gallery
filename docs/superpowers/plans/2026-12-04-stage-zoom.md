# Stage zoom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw every tile at one stage zoom in a full-height box: small fixed tiles centred between bands, tall ones scrolling.

**Architecture:** The pure fitting maths in `src/lib/tiles/sizing.ts` replaces per-tile `frameScale` with `stageZoom`, `roomFor` and `fitTile`. `FrameHost` wraps each iframe in a scrollable window sized to the box in the tile's pixels. `Stage.svelte` lays out with the new boxes, keeps presses inside the live window away from carousel drags, and gives previews the same bands.

**Tech Stack:** SvelteKit 3 (Svelte 5 runes), TypeScript, Vitest (jsdom), Playwright (Chromium, desktop and iPhone projects).

**Spec:** `docs/superpowers/specs/2026-12-04-stage-zoom-design.md`, amending §6.1, §6.3 and §6.4 of `docs/superpowers/specs/2026-12-04-tessera-design.md`.

## Global Constraints

- **Zoom:** z = clamp(H ÷ 800, 1, 1.5). Box height = H for every tile. Scale = min(z, W ÷ frame width).
- **The `+` card** stays at 3:4, full height.
- **Iframes** are appended once and never moved in the DOM (A1).
- **Tile colours** go through `safeColour`. No `{@html}`.
- **Copy** is in British English.
- **E2E** runs in Chromium only, in the desktop and iPhone projects.

## Review Focus

1. **A press, drag or vertical wheel on the live tile's bands or scroll bar** must not change tile or page. A horizontal wheel still moves the carousel.
2. **A tile that settles at another size after it starts:** its box width follows, and nothing loops between what is offered and what it settles at.
3. **On a phone, a fixed tile wider than W at zoom 1** (Six Count, 560 px, on a ~350 px stage) is scaled to fit, with no sideways scroll.
4. **A scrolled tall tile that becomes a neighbour:** the shield covers its whole window, and its scroll position is kept.
5. **A tile with no colour anywhere:** its bands fall back to the card surface, never transparent and never an unchecked colour.

---

### Task 1: Fitting maths

**Files:**
- Modify: `src/lib/tiles/sizing.ts` (add `stageZoom`, `roomFor`, `fitTile`, `TileFit`; remove `frameScale`)
- Test: `src/lib/tiles/sizing.test.ts` (replace the `frameScale` tests)

**Interfaces:**
- Produces:
  - `REFERENCE_HEIGHT = 800`, `MAX_ZOOM = 1.5`
  - `stageZoom(zone: Size): number`
  - `roomFor(aspect: number, zone: Size, zoom: number): Size` returns `{ width: min(zone.height·aspect, zone.width) / zoom, height: zone.height / zoom }`
  - `interface TileFit { box: Size; scale: number; view: Size; frame: Size; scrolls: boolean }`
  - `fitTile(frame: Size, zone: Size, zoom: number): TileFit`:
    - `scale = max(0.05, min(zoom, zone.width / frame.width))`
    - `box = { width: frame.width·scale, height: zone.height }`
    - `view = { width: frame.width, height: zone.height / scale }`
    - `scrolls = frame.height > view.height + 0.5`
    - A non-finite or non-positive frame gives scale 1 and box = zone.

- [ ] **Step 1: Write the failing tests** in `sizing.test.ts`:
  - `'the stage zoom is 1 up to an 800 px stage, follows its height, and stops at 1.5'`: H 600 → 1; H 920 → 1.15; H 1400 → 1.5.
  - `'a tile that can resize is offered its box in its own pixels at the zoom'`: `roomFor(16/9, {1600, 920}, 1.15)` → width = min(920·16/9, 1600)/1.15, height = 800. Also aspect 4 → width 1600/1.15.
  - `'a tile offered its whole room fills its box exactly'`: frame = room → box.width = room.width·z, scale = z, no scroll.
  - `'a small fixed tile is drawn at the zoom, centred in a full-height box'`: 560×400, zone 1600×920, z 1.15 → scale 1.15, box (644, 920), view (560, 800), scrolls false.
  - `'a tall fixed tile is drawn at the zoom and scrolls'`: 400×1336 → scale 1.15, box (460, 920), view (400, 800), scrolls true.
  - `'a tile wider than the stage at the zoom is scaled to fit the width'`: 1600×400 in zone 1200×920, z 1.15 → scale 0.75, box (1200, 920), no scroll. 560×400 in zone 350×600, z 1 → scale 0.625.
  - `'a nonsensical frame falls back to the zone'`: frame width 0 or NaN → scale 1, box = zone.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/lib/tiles/sizing.test.ts`. Expected: FAIL (the exports aren't defined).
- [ ] **Step 3: Implement** in `sizing.ts`. Delete `frameScale` and its tests.
- [ ] **Step 4: Run them and watch them pass.** Same command. Expected: PASS. `Stage.svelte` still imports `frameScale`, so `npm run check` fails until Task 3 (Task 3 replaces the import).
- [ ] **Step 5: Commit together with Task 3.** The tree must type-check at each commit.

### Task 2: A window for every frame

**Files:**
- Modify: `src/lib/tiles/frame-host.ts`
- Test: `src/lib/tiles/frame-host.test.ts`

**Interfaces:**
- Produces:
  - `Placement` gains `viewWidth: number; viewHeight: number; scrolls: boolean; background?: string`. `width`/`height` stay as the box on screen; `scale` stays as tile px → screen px.
  - DOM: `div.frame-wrap` > (`div.frame-view` > iframe) + `div.frame-shield`.
  - `place()`:
    - The wrap is `viewWidth × viewHeight`, transformed by `translate(x − viewWidth/2, y − viewHeight/2) scale(scale)`. Its background is `p.background` when given.
    - `.frame-view` fills the wrap, with `overflow-y: auto` when `scrolls`, else `hidden`, `overflow-x: hidden` and `overscroll-behavior: contain`.
    - The iframe is `frameWidth × frameHeight`, with `margin-top = max(0, (viewHeight − frameHeight)/2)`.
- Consumes: none.

- [ ] **Step 1: Write the failing tests:**
  - `'the window is the box in the tile’s pixels, and a shorter frame sits centred on its band colour'`: view 560×800, frame 560×400 → wrap 560×800, iframe margin-top 200px, wrap background as given, view overflow-y hidden.
  - `'a taller frame scrolls inside its window'`: view 400×800, frame 400×1336, scrolls → overflow-y auto, margin-top 0.
  - `'the shield covers the whole window, not the scrolled content'`: the shield's parent is the wrap, not `.frame-view`.
  - Existing tests: update their `place()` calls to include `viewWidth`/`viewHeight`/`scrolls`, and assert that the iframe's parent is `.frame-view`.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/lib/tiles/frame-host.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and watch them pass.** Expected: PASS.
- [ ] **Step 5: Commit together with Task 3.**

### Task 3: The stage lays out by the zoom

**Files:**
- Modify:
  - `src/lib/ui/Stage.svelte` (boxes, offers, placement, pointerdown)
  - `src/lib/ui/SlotPreview.svelte` (bands)
  - `src/lib/tiles/stage-controller.svelte.ts` (record `background_color` from the manifest)
- Test:
  - `tests/e2e/stage.spec.ts`
  - `tests/e2e/support/tiles.ts` (new fixtures `SMALL` 560×400 and `TALL` 400×1336, each with a `background_color`)
  - `src/lib/tiles/stage-controller.test.ts`

**Interfaces:**
- Consumes `stageZoom`, `roomFor` and `fitTile` (Task 1), and `Placement` (Task 2).
- Produces:
  - `StageController.backgrounds: Record<string, string>`, keyed by tile URI.
  - `StageTile.manifest` gains `background_color?: string`.
  - `SlotPreview` props: `aspect` is the frame's own aspect (for picking a screenshot); new `fill: number` (0 < fill ≤ 1) is the shown frame height ÷ box height.

**Behaviour:**
- **Zoom:** `zoom = stageZoom(zone)`.
- **Offer:** `offer(item) = frameRequest(roomFor(requestAspect(item), zone, zoom), sizingOf(item))`, used for `attach` and for the zone effect.
- **Frame:** `frameOf(item) = stage.frameSizes[key] ?? offer(item).want`.
- **Fit:** `fits = items.map(fitTile(frameOf(it), zone, zoom))`. The boxes are `fits[i].box`, plus `boxFor(PLUS_ASPECT, zone)` for the `+` card.
- **Placement:** `scale = fit.scale × slot.scale`, `view = fit.view`, `frame = fit.frame`, `scrolls = fit.scrolls`.
- **Band colour:** `safeColour(preview.backgroundColor) ?? safeColour(backgrounds[uri]) ?? safeColour(preview.themeColor) ?? 'var(--surface-raised)'`.
- **pointerdown:** a target inside a `.frame-wrap` without `inert` returns early (the live tile owns it).

- [ ] **Step 1: Write the failing tests:**
  - **e2e** `'a small fixed tile is drawn at the stage’s zoom, centred in a full-height space'`: SMALL then PLAIN, settled on SMALL.
    - The iframe's on-screen size is 560·z × 400·z (±2), with z computed from the slot height H.
    - The slot's height equals PLAIN's current height when it is current.
    - The iframe is centred vertically in the slot (±2).
  - **e2e** `'a tall fixed tile scrolls inside its space, and scrolling it changes neither tile nor page'`: TALL then PLAIN, settled on TALL.
    - The iframe's on-screen width is 400·z (±2).
    - `.frame-view` scrollHeight > clientHeight.
    - A mouse wheel of deltaY 300 over the frame makes scrollTop > 0.
    - A mouse drag of 200 px down, starting on the window's band or scroll-bar edge, leaves data-index 0 and the page unchanged.
  - **e2e** `'a wide tile keeps its own shape inside the safe zone'` becomes `'a wide tile keeps its own shape, in a full-height space'`:
    - The iframe's on-screen aspect is ≈ 4.
    - The slot is as tall as PLAIN's slot when current.
    - The box stays inside the viewport.
  - **unit** `stage-controller`: `'remembers a tile’s background colour from its manifest'`.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/lib/tiles/stage-controller.test.ts`, then `CI=1 npx playwright test tests/e2e/stage.spec.ts --reporter=line`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the Behaviour above, and give `SlotPreview` its `fill` band: the shot is `fill × 100%` tall, centred, `object-fit: cover`, on the band colour.
- [ ] **Step 4: Run the whole suite.** Run `npm test && npm run check && CI=1 npx playwright test --reporter=line`. Expected: all pass.
  - Visual baselines that show the stage may change on purpose. Update them with `--update-snapshots` only after looking at the new images, and ledger it as a ruling.
- [ ] **Step 5: Commit** Tasks 1–3 together, with the spec, the design and this plan:

```bash
git add -A src tests docs
git commit -m "feat: one stage zoom and a full-height space for every tile"
```
