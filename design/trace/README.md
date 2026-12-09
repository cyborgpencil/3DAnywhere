# design/trace

**Image Trace tool** (designed 2026-12-05, built 2026-12-09 inside SVG Mode `Alt+4`). Desktop frames (1280 × 720) in `mockups/`; source `mockups/trace_v2.py` (uses `design/mockup-kit/sketch_tools_kit.py`; render with `python trace_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 trace-*.html`). PNGs are git-ignored.

**What it is:** an SVG Mode tool (`Alt+4`) that turns an image already in the project (the Images folder; image import, scale, opacity, lock and Remove are drawn in `design/project-images`) into normal sketch geometry. You set a **boundary** (draw it with the sketch tools or click a closed shape); only pixels inside it are read. **Exclude areas** (extra closed shapes inside the boundary) skip spots such as a stamp or a title block. Parameters change a live turquoise preview computed in `traceImage.worker.ts` (`@3da/compute`); Enter adds the result as plain lines, arcs and curves on a layer, in one undo step, so Extrude, Hatch fill, Offset and Export for machine all work on it. Inner-screen docking (`752 × 835`) lives in `design/svg-mode/mockups/svg-mode-05-inner-screen.html`.

## Frames

| Frame                    | Viewport     | Status                                       | Shows                                                                                                                                                                                                                                     |
| ------------------------ | ------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trace-1-boundary-v1`    | `1280 × 720` | built (`features/svg-mode/src/trace`)        | SVG Mode (`Alt+4`) left rail with **Trace** active; the image from the Images folder under the sketch; a boundary being drawn (first node orange = can close); the panel with parameters dimmed and Trace off until a boundary is closed. |
| `trace-2-logo-preset-v1` | `1280 × 720` | built (`traceEngine.ts`, `traceFit.ts`)      | **Logo** preset: Outline mode of dark areas, smooth curves; live turquoise preview with nodes at sharp corners; specks skipped (grey dashed rings); the scan edge and stain outside the boundary ignored.                                 |
| `trace-3-line-art-v1`    | `1280 × 720` | built (`traceThinning.ts`)                   | **Line art** preset: **Centerline** mode makes one open line along each stroke (pen, laser engraving, drag knife); a stroke outside the boundary is left out; Put on Draw.                                                                |
| `trace-4-part-photo-v1`  | `1280 × 720` | built (`traceThinning.ts`, `traceFit.ts`)    | **Part photo** preset: **Edge** mode (contrast, with Blur 3.0 px against metal grain); the boundary cuts out the bench, ruler and pencil; Lines + arcs gives a rounded rectangle, circles and a slot; Auto straighten on.                 |
| `trace-5-drawing-v1`     | `1280 × 720` | built (`traceCommands.ts`, `traceEngine.ts`) | **Drawing** preset on a tilted scan: Lines + arcs, **Auto straighten** (H and V badges on the true-square result), **Skip text** on, two orange **Exclude areas** (title block, corner stamp).                                            |

## Panel

Slide-out panel v2 at the top right, same look as Offset: **Image** (from the Images folder), **Put on** (layer), **Boundary** Draw / Pick, **Exclude areas**; then **Preset** (Logo, Line art, Part photo, Drawing; Custom shows once any value is edited), **Mode** (Outline, Centerline, Edge), sliders **Threshold**, **Blur** (Edge only), **Ignore specks** (px), **Smoothing**, **Corner angle**, **Simplify** (mm), **Fit to** (Free curves, Lines + arcs), and the checks **Invert**, **Auto straighten**, **Skip text**. `✓ Trace` or Enter applies, `✗ Cancel` or Esc discards (panel behaviour v2).

| Preset     | Mode       | Fit to       | Notes                                  |
| ---------- | ---------- | ------------ | -------------------------------------- |
| Logo       | Outline    | Free curves  | specks ignored, smooth, Put on Engrave |
| Line art   | Centerline | Free curves  | open lines, Put on Draw                |
| Part photo | Edge       | Lines + arcs | Blur, Auto straighten, Put on Cut      |
| Drawing    | Outline    | Lines + arcs | Auto straighten, Skip text, Put on Cut |

## Resolved guesses (project agent, owner self-approve rule 2026-12-04; any can be reopened)

- **TR1 (RESOLVED in SVG Mode):** Moved out of Sketch `Modify` onto the dedicated **SVG Mode** (`Alt+4`) left rail (`Trace` button, `rail-svg-trace`, plus Command Search `Trace image` which auto-enters SVG Mode), keeping Sketch `Modify` decluttered.
- **TR2:** the image is one of the project's images (Images folder); the last placed one is picked and the Image row changes it. Several images can be traced one after another; one Trace run reads one image.
- **TR3:** the boundary is required; it is drawn with the existing sketch tools or picked as a closed profile, and is not kept after Enter (the traced geometry is).
- **TR4:** presets only fill in values; any edit switches the Preset to **Custom**. The last used values are remembered per device.
- **TR5:** **Edge** mode follows contrast, not darkness, and is the only mode where Blur applies (greyed otherwise).
- **TR6:** **Fit to Lines + arcs** is the default for Part photo and Drawing (editable, dimensionable geometry); Logo and Line art use free curves.
- **TR7:** **Auto straighten** snaps lines within 3° of horizontal or vertical square and adds H and V constraints; arcs near-concentric are not constrained in this step.
- **TR8:** **Skip text** drops text-like and dimension-mark shapes (small thin clusters, arrows); **Exclude areas** handle everything else.
- **TR9:** the result uses the image's scale (set in the Images folder) so it comes out in mm; an unscaled image asks for a scale first (a hint in the Image row).
- **TR10:** the output is plain sketch geometry on the chosen layer in one undo step; the preview runs in a worker and never blocks drawing; very large results ask before adding (limit `20,000` nodes, a guess).
- **TR11 (Inner-screen support, RESOLVED):** Below `1000 px` / on coarse pointers, `TracePanel` docks right of the `x = 376` fold (`design/svg-mode/mockups/svg-mode-05-inner-screen.html`) with `>= 44 px` touch targets.

## Open questions

- **Tracer library (licence) — RESOLVED (2026-12-09):** `potrace` is GPL, which the licence gate (`ARCHITECTURE.md` §10) rejects. Implemented with our own permissive pure-TypeScript marching-squares contour tracer, Zhang-Suen centerline thinning, Sobel edge detector, and RDP + line/arc fitter inside `@3da/compute` (`traceImage.worker.ts`) hosted in SVG Mode (`Alt+4`), with zero GPL dependencies.
- **Part photo quality:** edge detection on real photos with shadows may need a perspective or lens correction step; not designed.
- **foldable inner screen:** Trace panel adapts below `1000 px` with crease-safe positioning (`design/svg-mode/mockups/svg-mode-05-inner-screen.html`).
- **Project images and full-state saving** are designed in `design/project-images` and are not repeated here.
