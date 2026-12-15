# 3D Text / Emboss & Deboss

Feature flag: `textEmboss` (default **OFF**).

## Goal

Let users add molded text outlines in Sketch mode and raised (`Emboss`) or recessed (`Deboss`) or standalone (`New body`) 3D text directly on planar solid faces in Part mode, producing watertight B-Rep solids that export cleanly to STL and 3MF.

## Guesses & Decisions (RESOLVED)

- Entry points live behind `isFeatureEnabled('textEmboss')`:
  - Sketch mode: `Shapes -> Text` (`shapes-text`).
  - Part mode: `More -> Text / Emboss` (`part-more-text-emboss`).
- Typography uses an embedded proportional geometric vector stroke font (`features/sketch/src/text/glyphFont.ts`) covering `A–Z`, `a–z`, `0–9`, space, and common CAD markings, inflated with round joins/caps and unioned per glyph & word via `clipper2-ts` (`generateTextOutlines`) so outer contours and inner counter holes (`O`, `A`, `B`, `D`, `0`, `4`, `6`, `8`, `9`, etc.) stay closed and non-self-intersecting.
- Applying in `Emboss` creates a face-attached `PlaneNode` + closed outline `SketchNode` + positive `ExtrudeFeature` (`operation: 'join'`) targeting the face's body in one undoable batch. Applying in `Deboss` uses a negative `CutFeature`.
- Panel layout adapts below `1000 px` to stay strictly left of the `x = 376` inner-screen fold crease.

## Mockups (B&W Sketches)

- `text-emboss-01-desktop` (`1280 × 720`): Desktop Part/Sketch floating `Text / Emboss` card with Text, Mode (`Sketch | Emboss | Deboss | New`), Depth, Height, Stroke, Spacing, Align, X/Y/Angle, Target face, and Apply/Cancel.
- `text-emboss-02-inner` (`752 × 835`): Inner-screen layout keeping `Text / Emboss` strictly left of the fold crease.
