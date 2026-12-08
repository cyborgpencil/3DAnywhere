# e2e

Playwright journeys (`*.spec.ts`) and input drivers. The single source of truth for the 18 kept journey files (23 tests × 3 projects = 69 runs) is `TEST-COVERAGE.md` in the repo root; policy lives in `TESTING.md`.

## Drivers & helpers (`drivers\`)

- `mouse.ts`, `touch.ts`, `pen.ts` — the **mouse**, **touch**, and **pen** drivers (`pen.ts` uses Chrome DevTools Protocol `Input.dispatchMouseEvent` with `pointerType: 'pen'`). Only `drivers\` is allowed to use raw device APIs.
- `cameraFrames.ts` — helper queries for camera state and named-view assertions.
- `extrudePanel.ts` — shared main UI v2 helpers: `typeOnNumberPad(page, value)` (digits, `.`, `+ − * /`, `Done`), `setExtrudeDepth(page, value)`, and `setExtrudeThickness(page, value)`.
- `screenshot.ts` — `expectV2Screenshot` for Linux CI pixel comparisons against the `design\` v2 frames (`animations: 'disabled'`, `maxDiffPixelRatio: 0.01`, `<canvas>` masked).

## Fixtures (`fixtures\`)

- `sketchParityDoc.ts` — shared expected document fixtures for sketch parity journeys.

## Live main UI v2 `data-testid`s

| Area                     | Key `data-testid`s                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell & status pill      | `app-shell`, `app-canvas`, `status-pill`, `toast-bar`, `axis-triad`, `desktop-tooltip`, `canvas-context-menu`                                                                                                                                                                                                                                                                                       |
| Left rail (`LeftRail`)   | `mode-dropdown` (opens `mode-menu` with `mode-sketch`, `mode-part`, `mode-mesh`), `rail-tool-sketch.line` / `.arc` / `.circle` / `.rect`, `rail-tool-dimensions.dimension`, `rail-tool-3d-view.constrain`, `rail-construct`, `rail-show-constraints`, `rail-part-extrude`, `rail-part-revolve` / `-fillet` / `-chamfer` / `-hole` / `-shell` / `-boolean` / `-pattern`, `rail-features`             |
| Right rail (`RightRail`) | `rail-select`, `rail-spline`, `rail-move`, `rail-rotate`, `rail-scale`, `rail-array`, `rail-measure`, `rail-snap`, `snap-active-dot`, `rail-show`, `rail-undo`, `rail-redo`, `rail-settings`                                                                                                                                                                                                        |
| Sliders & pull tabs      | `rail-slider-size`, `rail-slider-str`, `rail-pull-left`, `rail-pull-right`                                                                                                                                                                                                                                                                                                                          |
| Bottom tabs              | `bottom-tabs`, `bottom-tab-<N>`, `bottom-tab-add`, `bottom-files`                                                                                                                                                                                                                                                                                                                                   |
| View cube & 6-button fan | `view-cube-cluster`, `view-cube-card`, `view-cube`, `view-cube-face-top` / `-front` / `-right` / `-back` / `-left` / `-bottom`, `view-cube-corner-iso-ne`, `view-tools`, `view-cube-look-at`, `view-cube-home`, `view-cube-fit`, `view-cube-zoom-in`, `view-cube-iso`, `view-cube-roll-right`                                                                                                       |
| Dialogs, menus & panels  | `tool-popup`, `tool-popup-pill`, `extrude-panel`, `move-panel` (`move-x` / `move-y` / `move-z` with `move-x-input` …, `move-apply`, `move-cancel`), `extrude-direction-flip`, `number-pad`, `snap-menu`, `show-menu`, `show-sketch-dimensions`, `show-constraints`, `settings-menu`, `files-menu`, `features-panel`, `features-open-outliner`, `outliner-panel`, `new-sketch-panel`, `about-dialog` |
