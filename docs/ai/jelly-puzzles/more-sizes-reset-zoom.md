# Jelly Puzzles: 40 pieces, safer reset button, zoom lock

## Asks
1. Add a 40-piece puzzle size.
2. Move "Start over" away from the picture-hint (eye) button so toddler fingers don't hit it by mistake.
3. Stop the page from zooming.

## Plan / what was done
- **40 pieces**: added `{c:8,r:5}` to `LEVELS` (8x5 fits the 4:3 picture with nearly square cells).
  The level icon's gap now scales with the square size so the tiny 8x5 grid stays readable.
- **Reset placement**: "Start over" moved into its own `#reset` group with `margin-left:auto`, pinned to the
  far right of the toolbar. Eye and sound stay together in the middle. On narrow phones the bar scrolls,
  so reset is off screen until you scroll the bar, which is fine for this use.
- **Zoom lock** (iPad Safari ignores `user-scalable=no`):
  - `touch-action:manipulation` on every element stops double-tap zoom (the stage keeps `touch-action:none`).
  - `gesturestart/change/end` and multi-touch `touchmove` are blocked to stop pinch zoom.
  - ctrl+wheel (trackpad pinch) and Ctrl/Cmd +/-/0 are blocked on desktop.

## Tests
- Added a 40-piece case to the level loop, a full 40-piece solve, a check that reset is >48px from the eye button,
  and a check that ctrl-wheel and gesturestart are blocked.
- The full-solve tests get a 120s timeout because the parallel suite made them slower than the 30s default.
- Gotcha: the default config reuses whatever is already on :4173 (a local Docker container serves the old
  build there). To test this checkout, run the tests on a different PORT.
