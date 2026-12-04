# Device spike checklist

The spike page at **`/spike`** answers the questions an emulator can't: does a scaled tile frame take taps where you tap, do keys reach it, how does the app run once installed, and does sign-in survive the round trip. Run it on each device below and note anything that fails.

It runs one public tile (Minesweeper, `at://did:plc:izttpdp3l6vss5crelt5kcux/ing.dasl.masl/3mcjwwoqjqs2v`) three times: at 1×, 0.6× and 1.6×.

## What to check on every device

1. **Display** reads `browser` in a tab and `standalone` once installed (on iOS: `standalone (iOS home screen)`).
2. Every line under Display has a ✓. **Runs tiles** must; the others are for the record.
3. All three frames say **live** within a few seconds, and Minesweeper is drawn in each.
4. **Taps land where you tap.** In each frame, tap one particular square, such as the top-left one, and check that square opens rather than a neighbour. This matters most at 0.6× and 1.6×: the frame is scaled with a CSS transform.
5. **Input reaches each frame.** After a tap in a frame, its **focus entries** goes up and **Focus is in** names that frame. To count again, tap outside the tiles first, then back in.
6. **Keys stay in the tile.** With a frame focused, press a few keys (arrows, space, letters; use a hardware keyboard on iPad). That frame's **keys leaked** stays at 0, and Tessera's own key count does not move.
7. **Scrolling and zoom.** Scroll the page past the frames with a finger on a tile and off it. The page should scroll, and pinch-zoom should not get stuck inside a frame.
8. **Sign-in.** Enter your handle and press **Test sign-in**. You go to your PDS's sign-in page, then come back to `/spike`, which should say **Signed in as @you: OAuth works here.** Note whether, when installed, sign-in opened inside the app or in a separate browser, and whether it came back to the app.

## iPhone and iPad (Safari): Add to Home Screen

1. Open `https://tessera.renderg.host/spike` in Safari.
2. Run checks 1–8 in the tab first.
3. Tap **Share**, then **Add to Home Screen**. Keep the name "Tessera" and tap **Add**.
4. Open Tessera from the home screen. Check that it has no Safari toolbar and that the status bar area looks right (dark and light).
5. Go to `/spike` (or open it from a bookmark) and run checks 1–8 again. Check 1 must read `standalone (iOS home screen)`.
6. iPad only: run checks 4–6 with a hardware keyboard and with a trackpad, and once in Split View.
7. Rotate the device during checks 3–4. The frames keep running and taps still land correctly.

## Mac (Safari): Add to Dock

1. Open `https://tessera.renderg.host/spike` in Safari (macOS 14 or later).
2. Run checks 1–8 in the tab.
3. Choose **File ▸ Add to Dock…**, keep the name "Tessera", and click **Add**.
4. Open Tessera from the Dock: it opens in its own window. Run checks 1–8 again. Check 1 must read `standalone`.
5. Trackpad: two-finger scroll over a tile and off it (check 7). Pinch-to-zoom over a tile should not zoom the whole app.

## Mac (Chrome): Install

1. Open `https://tessera.renderg.host/spike` in Chrome.
2. Run checks 1–8 in the tab.
3. Click the **Install** icon at the right of the address bar (or **⋮ ▸ Cast, save and share ▸ Install page as app…**) and confirm.
4. Tessera opens in its own window. Run checks 1–8 again. Check 1 must read `standalone`.
5. Check that the window's title bar uses Tessera's colour in light and dark mode.

## On a gallery (every device)

These need a signed-in gallery with at least three tiles on a page, one of them interactive (Minesweeper or a counter). Run them in the tab and once installed.

9. **Enter goes into the tile.** Click an empty part of the page (not a tile), then press **Enter**. The tile in the middle takes the keyboard: press an arrow or a letter and the tile responds, and Tessera does not change tile. This is the one most likely to fail in Safari, where focusing a frame from script may not move the keyboard into it. If it fails, note whether clicking into the tile first works.
10. **A tap on a neighbour brings it to the middle.** Without dragging, tap the partly visible tile to the right of the current one. It glides to the middle, and the tap doesn't also act on the tile itself (no square opens, no counter goes up). Then tap it again: now the tap reaches the tile.
11. **⌥ and the arrows.** With a hardware keyboard, press **⌥→**: the tile in front moves one place right and stays in front. **⌥↓** moves the page down the rail. With VoiceOver on, each move is read out ("Moved Minesweeper to position 2 of 5").
12. **Moves are read out from inside sheets too.** With VoiceOver on, open **Organise**, choose a page's handle and pick **Move down**: "Moved page … to position …" is read out. Close Organise, open the tile menu (hold the tile's name on iPhone) and pick **Move right**: that is read out too. Sheets carry their own announcer and the page's comes back 60 ms after a sheet closes; note any move that isn't read.

## Recording results

For each device and mode (tab, installed), note:

- the browser line from the Display list
- pass or fail for checks 1–12, with a sentence on any failure (which frame, which scale, what happened)
- whether sign-in opened in-app or in a separate browser, and where it returned to.

Failures in checks 4–6 at 0.6× or 1.6× change the stage design (spec §6.3), so report those first.
