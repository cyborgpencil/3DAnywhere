# features/measure-mode

Measure Mode (`Alt+9`, default-OFF `measureMode` flag): measure real parts from a camera photo. Design: `design/measure-mode/README.md`; research and phases: `docs/reference/measure-mode/README.md`. The scale maths lives in the shared `../photo-calibration/` package.

## Layout

| File                                 | What it holds                                                                                                                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `measureTypes.ts`, `measureStore.ts` | Session state, pure transitions (`pickMeasurePoint`, `finishMeasureTool`, `withCalibration`...) and the tiny external store shared by rail and chrome. **Eager**, no heavy imports. |
| `measureTools.ts`                    | Tool specs (point counts, hints) and `buildMeasureModeRailActions`. Eager.                                                                                                          |
| `useMeasureModeSession.tsx`          | Feature-owned session hook (mode slot, rail actions, lazy chrome render). Eager.                                                                                                    |
| `measureMath.ts`, `measureEngine.ts` | Distance, polyline, 3-point circle, Kasa circle fit, angle, bolt circle; `buildMeasurement` turns picked photo pixels into metrics + overlay.                                       |
| `units.ts`                           | `mm` / `in` / fractional `1/64 in` formatting and display snaps.                                                                                                                    |
| `edgeSnap.ts`, `stageView.ts`        | Sobel edge snap and the pan / zoom view maths.                                                                                                                                      |
| `camera.ts`, `calibrationActions.ts` | `getUserMedia` + file photos (scaled to `3200 px`), calibration from picks or a detected marker sheet, rectification, sheet download.                                               |
| `ui/`                                | Lazy chrome: stage (canvas, loupe, overlay), setup panel, calibration fields, results panel, `measurePanels.css`.                                                                   |

Only `ui/MeasureChrome` and what it imports load lazily (`app/src/measure/measureModeFeature.ts`); keep the eager files free of `photo-calibration` runtime imports (type imports only).

## Tests

`*.test.ts(x)` beside each file (Vitest), `e2e/journeys/measure-mode.spec.ts` (Playwright, `?flag-measureMode=1`). Counts live in `TEST-COVERAGE.md`.
