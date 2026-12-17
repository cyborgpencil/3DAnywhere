# design/measure-mode

**Measure Mode (`Alt+9`)** measures real parts from a camera photo: capture or open a photo, set the true scale (two points, a known object, or a printed marker sheet), then measure distances, polylines, circles, hole-to-hole, bolt circles and angles in `mm`, `in` or fractional `in`. It runs offline in a lazy mode (`app/packages/features/measure-mode/`) on top of the shared photo-calibration core (`app/packages/features/photo-calibration/`, reused later by Shaper Trace). It sits behind the default-OFF `measureMode` flag (`?flag-measureMode=1` preview) until Phase 2 is live. The right-rail `Measure` tool (`M`, sketch-plane distance) is unchanged. Research and the phased plan: `docs/reference/measure-mode/README.md`.

Black-and-white sketches (`1280 × 720` desktop, `752 × 835` inner screen with the fold crease at `x = 376`) live in `design/measure-mode/mockups/`; the sketch spec is `q260-measure-mode-p1.json` (PNGs are git-ignored).

## Frames

| Frame                          | Viewport           | Status | Shows                                                                                                                                                                                                               |
| ------------------------------ | ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `measure-01-desktop-calibrate` | `1280 × 720`       | built  | Photo stage with a calibration line across a credit card and a printed marker sheet; left `Measure` card: `1 Photo`, `2 Calibrate` (tabs, presets, `Detect markers`, `Print sheet...`), scale readout, units, snap. |
| `measure-02-desktop-measure`   | `1280 × 720`       | built  | Tool strip, a distance with `dX`/`dY`, a 3-point circle with a magnifier loupe, and the `Results` list (the sketch also shows `Export CSV`, which is Phase 2).                                                      |
| `measure-03-inner-calibrate`   | `752 × 835` (`3x`) | built  | Inner screen: photo stage left of the crease, setup card docked right of `x = 384`, `>= 44 px` targets.                                                                                                             |
| `measure-04-inner-measure`     | `752 × 835` (`3x`) | built  | Inner screen: finger loupe offset above the touch, big tool buttons, results docked right of the crease, bolt circle.                                                                                               |

## Phase 1 behaviour (RESOLVED 2026-12-17)

- **Flow:** camera or photo, then calibrate, then measure, with a status line under the stage. The left rail carries `Camera`, `Photo`, `Calibrate` and the six tools; tools unlock once a scale exists (disabled with the reason `Calibrate the photo scale first`).
- **Calibration:** `Two points` (type the known length), `Known object` (credit card `85.60 × 53.98 mm`, US quarter `24.26 mm`, A4, Letter, 150 mm ruler), or `Fiducial sheet` (4 corner markers, homography, `Rectify photo` for a straight-on true-scale view). The scale readout shows `mm/px` and the estimated `± mm` error.
- **Picking:** press to see the loupe (4x, offset up and aside so a finger never covers it), release to pick. Edge snap moves the pick to the strongest image edge within `8 px` and is on by default. Middle or right drag pans, the wheel zooms at the pointer, `Enter` finishes a polyline or bolt circle, `Esc` or `Backspace` removes the last pick.
- **Units:** `mm`, `in`, `in 1/64` (nearest reduced `1/64`, for example `1 43/64 in`); display snaps `No snap`, `0.1 mm`, `0.5 mm`, `1/64 in`.

## Open Questions & Chosen Defaults

1. **Shortcut:** the plan guessed `Alt+8`, but `Alt+8` is Materials, so Measure is `Alt+9` (`Digit9`). _(Reversible in `measureMode.ts`.)_
2. **Flag:** `measureMode` is default-OFF until Phase 2 is live, then ON. The flag cap in `featureFlags.test.ts` moved from `17` to `18` for it.
3. **Marker family:** `DICT_3DA_4X4`, a self-generated ArUco-style 4×4 dictionary (16 markers, minimum Hamming distance 6 between any two marker rotations). It is not byte-compatible with the OpenCV ArUco tables; it keeps the bundle small and is shared with Shaper Trace. _(Swap to a stock dictionary only if a third-party tool must read the sheet.)_
4. **Photo size:** photos are scaled to at most `3200 px` on the long side in memory; marker detection runs on a `1800 px` copy in a lazy worker.
5. **Not in Phase 1:** persistence (measurements live until the app closes; saved sets come with the Phase 2 schema bump), exports, Send to Params, Draw or Scan, tilt warning, parallax and lens profiles.
