# Stage zoom: one zoom, one height, for every tile

> **Superseded 7 Dec** by one card for every tile, at 1× ([issue #5](https://github.com/renderghost/at-tessera-webtiles-gallery/issues/5); spec §6.1, §6.3).

Short design for a change to spec §6.1, §6.3 and §6.4 (`2026-12-04-tessera-design.md`), approved by Barry on 4 Dec.

## Why

On the live site, tiles that declare a fixed size were scaled one by one to the stage height: Six Count (560 × 400) at 2.3×, Picture Tune (400 × 1336) at 0.65×, Beat Post (400 × 1480) at 0.59×. Tiles that can resize ran at 1×. Text and controls changed size from tile to tile, small tiles looked bloated and tall ones unreadable. Barry wants one solution for fixed-size tiles and the rest, and consistency as you move between tiles.

## Goals

- Every tile's box is the stage's full height H, so the height never changes from tile to tile.
- Every tile is drawn at one zoom, so text is the same size from tile to tile.
- Tall tiles scroll instead of shrinking; small fixed tiles no longer balloon.

**Non-goals:** sideways scrolling (a too-wide tile is scaled to fit the width, as before), and any change to content-height tiles (`fit: "height"` still caps the frame and the tile scrolls itself).

**Anti-goals:** a scroll area that steals the carousel's gestures, or a preview that jumps when the tile starts.

## Approaches

- **Per-tile cap, shorter box** (capping a tile's zoom at 1.5× and letting its box be shorter): fixes the size of Six Count, but heights vary between tiles, and each tile still has its own zoom.
- **Per-tile cap, full-height box:** heights are steady, but each tile still has its own zoom.
- **Stage zoom (chosen):** one zoom for the stage, applied to every tile, in a full-height box. The only per-tile difference is width, plus bands or scrolling for fixed sizes. Barry picked this for consistency.

## Design

- **Zoom:** z = clamp(H ÷ 800, 1, 1.5). **Held at 1 for now:** the tile loader measures a frame as drawn, zoom included, so above 1 it takes every settle for a resize, guards the tile against clicks and tells it its size on screen (found in review, 4 Dec). The cap goes back to 1.5 once the loader measures the frame's own size.
- **Offer** (tiles that can resize): `(min(H·a, W) ÷ z, H ÷ z)` in tile pixels, through the existing `frameRequest` clamping. Fixed dimensions stay as declared.
- **Frame:** the settled size once the tile runs, else what was offered.
- **Scale:** `s = min(z, W ÷ frame width)`.
- **Box:** `(frame width × s, H)`.
- **Window**, in tile pixels: `(frame width, H ÷ s)`.
  - A shorter frame sits centred in it, between bands of the tile's background colour: the directory's `backgroundColor`, else the manifest's `background_color`, else the theme colour, else the card surface.
  - A taller frame scrolls vertically, in Tessera's own scroller, with `overscroll-behavior: contain`. Where the browser's scroll bar takes room, the window is widened by it, so the bar sits beside the tile.
- **Gestures:**
  - A press inside the live tile's window (bands, scroll bar) belongs to the tile and starts no carousel drag.
  - A horizontal wheel still moves the carousel.
  - A vertical wheel scrolls the window. Wheels over the frame chain from the tile to Tessera's scroller.
- **Previews:** the screenshot is drawn at the running tile's shown height, centred, on the same band colour. The screenshot is still picked by the closest aspect to the tile's own shape.
- **The `+` card:** unchanged (3:4, full height).
- **The directory's live preview** draws a tile the same way, in the pane's own space: its own zoom from the pane's height, full height, bands or scrolling. *(builder's call: one rule wherever a tile runs)*

## Left to the builder

The DOM shape inside FrameHost, under one constraint: the iframe is appended once, never moved (A1). Also left: how tests reach the scroller.
