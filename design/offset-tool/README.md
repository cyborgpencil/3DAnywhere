# design\offset-tool

**Offset from the host face** (4 frames drawn 2026-12-04; the owner picked approaches A and C on 2026-12-04 and asked for them to be designed and built in that order). Frames: `offset-tool\mockups\` (desktop 1280 × 720). Source: `offset_tool_v2.py` (uses `design\mockup-kit\sketch_tools_kit.py`, so the sketch rails, dialog and colours match the sketch tool frames). PNGs are git-ignored; rebuild them with `python offset_tool_v2.py`, then `python ../../mockup-kit/render_v2.py --size 1280x720 --scale 1 offset-0*.html`.

- **A · Face outline as reference:** a sketch on a face (`S`, frame `solid-05`) brings the face's outline in as dashed, locked reference lines and points. You can pick, measure and dimension to them; you cannot move or delete them, and they never export, extrude or close a profile.
- **C · Dimension to a reference:** the Dimension tool picks a sketch line and a reference edge or point (from A, or a body edge) and takes a typed distance. It is a normal driving solver dimension with the reference side fixed, so the offset holds when the body is rebuilt.
- The planned **Offset** tool (`sketch-tools-04`) is unchanged; letting it take a reference line as its source (approach B) is a later step.

Guesses G1 to G5 are RESOLVED (the agent approves its own design guesses, owner rule 2026-12-04) and listed in `DESIGN.md` §15 under "Offset from the host face".

## Frames

| Frame                              | Shows                                                                                                                                                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `offset-01-face-outline`           | Sketch 2 open on the top face of Extrude 1; the 60 × 40 mm face outline as dashed light grey reference lines with grey corner points; chip "🔒 Reference · Extrude 1 · top face · linked"; a turquoise circle drawn inside. |
| `offset-02-dimension-to-reference` | Dimension tool: Line 1 picked (orange) and the reference left edge picked (orange dashed); dialog Distance 8.00 mm (active), From Line 1, To 🔒 Ref · left edge, Kind Driving / Reference; orange dimension 8.00 mm.        |
| `offset-03-linked-after-change`    | Extrude 1 rebuilt 60 → 70 mm wide: the reference outline follows (old outline faint), Line 1 stays 8.00 mm from the left edge, chip "↻ updated from Extrude 1".                                                             |
| `offset-04-fixed-copy-warning`     | The source face is gone or no longer planar: references turn amber and stay as a fixed copy, chip "⚠ Fixed copy · face not found · not linked"; note on Mesh mode (fixed mesh outline polylines, no link).                  |

## Build order

Built: `offset-01` and `offset-04` (approach A, 2026-12-04); `offset-02` and `offset-03` (approach C, 2026-12-04).

1. **A:** reference entities in the sketch model (locked, excluded from profiles and export), created by sketch on face from the named planar face, rebuilt on upstream changes, fixed copy + warning chip when the face cannot be found.
2. **C:** the Dimension tool accepts a reference edge or point as one side; the dimension is a driving planegcs constraint with the reference geometry fixed.
3. **Cross-reference (`design/mode-transitions` `mt-04`, `mt-05`, `mt-17`):** `Project` (`Shift+P`, `Faces` mode) reuses this same `EdgeRef` link model for every tagged straight bounding edge of a picked planar face; untagged/curved boundary chords and non-planar faces (`geomType !== 'PLANE'` in `solidFaceTags.ts`) fall back to ordinary copied lines with a clear reason note in the Project card.

## Mesh mode

Mesh mode is still disabled in the Mode menu. When it comes, a sketch on a mesh face takes the outline from the mesh boundary and feature edges as fixed polylines (never linked); C works against them as fixed references (G5).
