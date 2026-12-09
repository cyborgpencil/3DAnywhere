# design/svg-mode

**SVG Mode (`Alt+4`)** separates 2D SVG artwork, sketch layers, machine toolpaths, 2.5D CNC simulation, SVG-to-extrude handoff, and **Trace image** (`@3da/compute`) into a dedicated lazy-loaded mode (`app/packages/features/svg-mode/`), decluttering **Sketch** mode while keeping the shared `SketchNode` document model.

Desktop frames (`1280 × 720`) and inner-screen frame (`752 × 835` at `3x`) live in `design/svg-mode/mockups/`; source `svg_mode_v2.py`. Redrawn SVG output frames live in `design/svg-outputs/mockups/`; image Trace frames live in `design/trace/mockups/`.

## Frames

| Frame                         | Viewport           | Status                                                        | Shows                                                                                                                                                                                                          |
| ----------------------------- | ------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `svg-mode-01-overview`        | `1280 × 720`       | built (`svgMode: true`, frame check registered)               | Mode dropdown set to `SVG` (`Alt+4`), SVG left rail (`Layers`, `Offset`, `Hatch`, `Outline`, `Combine`, `Trace`, `Extrude`, `Machine`), and `Features` › `Layers` open over a multi-layer sketch.              |
| `svg-mode-02-artwork-tools`   | `1280 × 720`       | built (frame check via `svg-outputs-hatch` spec)              | SVG Mode with `Hatch` active on the left rail and `Hatch fill` panel open over the layered sketch.                                                                                                             |
| `svg-mode-03-machine-extrude` | `1280 × 720`       | built (frame check via `svg-outputs-machine`/`extrude` specs) | SVG Mode with `Machine` active, `Export for machine` dialog open, numbered cut order + travel preview on canvas, and `Extrude` (`SVG to extrude`) / `Simulate` handoff.                                        |
| `svg-mode-04-trace`           | `1280 × 720`       | built (worker-backed `@3da/compute`, frame check registered)  | SVG Mode with `Trace` active on the left rail, `Trace image` panel open on `Logo` preset over a placed project image with closed boundary and live turquoise preview.                                          |
| `svg-mode-05-inner-screen`    | `752 × 835` (`3x`) | built (`svg-mode-trace.spec.ts` inner-screen check)           | Inner-screen crease-safe SVG Mode layout (`x = 376` dashed center fold): left rail (`44 px` touch targets), `Trace image` / tool panel docked wholly right of the fold (`x = 390..734`) with no fold crossing. |

## Resolved design guesses (`SM1`–`SM6`)

All RESOLVED (2026-12-09) under the self-approve rule and recorded in `design/DESIGN.md` §15:

- **SM1 (Mode & zero schema bump):** `SVG` registers in `MODE_REGISTRY` (`id: 'svg'`, `label: 'SVG'`, `shortcut: 'Alt+4'`, `digit: 'Digit4'`, `order: 4`, gated by `svgMode: true` default ON). All SVG layers, entities, and machine settings continue to live on `SketchNode` (`CURRENT_SCHEMA_VERSION` unchanged).
- **SM2 (Sketch targeting on entry):** Entering SVG Mode focuses the active sketch face-on (or opens the first sketch in the document, or creates `Sketch 1` on `XY` if none exists).
- **SM3 (SVG Mode left rail):** Eight direct actions replace Sketch's Modify artwork items: `Layers` (toggles Features › Sketch Layers), `Offset`, `Hatch` (`Hatch fill`), `Outline` (`Stroke to outline`), `Combine` (`Combine regions`), `Trace` (`Trace image`), `Extrude` (`SVG to extrude`), and `Machine` (`Export for machine…` + 2.5D Simulate). Drag-and-drop SVG (`svg-02`) and Import/Export SVG dialogs (`svg-wider-01..03`) remain available across modes.
- **SM4 (Sketch mode decluttering & command handoff):** `SketchLayersSection` and SVG artwork tools (`Hatch fill`, `Stroke to outline`, `Combine regions`) are removed from Sketch Mode's rail/panels (`Offset` stays in Sketch `Modify` for CAD sketch offsetting and is also on SVG Mode's rail). Triggering `Hatch fill`, `Stroke to outline`, `Combine regions`, `Trace image`, `SVG to extrude`, or `Files › Export for machine…` from Command Search or Files automatically switches into SVG Mode first.
- **SM5 (Inner-screen crease safety):** Below `1000 px` / on coarse pointers, SVG Mode panels dock on one half of the `752 × 835` screen (never straddling `x = 376`) with `>= 44 px` touch targets.
- **SM6 (Worker-backed Trace):** Image Trace (`traceImage.worker.ts`) runs on `@3da/compute` with transferable pixel buffers, chunked progress, `Abort`/cancel token support, LRU result caching, boundary & exclude masks, 4 presets + Custom, `Outline`/`Centerline`/`Edge`, `Free curves`/`Lines + arcs`, `Auto straighten` (3° snap + H/V constraints), `Skip text`, image-scale mm conversion, `20,000`-node warning guard, and single-undoable batch apply.
