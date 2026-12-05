# design\extrude

Phase 1 Model step. Frames: `design\main-ui\mockups\main-ui-inner-v2.png`, `design\sketch\mockups\sketch-4-extrude-open-sketch-v2.png`, and `design\sketch\mockups\sketch-6-extrude-open-thicken-v1.png`. See `design\DESIGN.md` §§8 and 15 and `ARCHITECTURE.md` §18 for the decided behavior and open guesses:

- Opening Extrude from a sketch looks at default iso so the solid preview is visible.
- Default depth is `10.00 mm`; `Direction` has `One side | Both` plus a flip button (`extrude-direction-flip`); no on-canvas depth arrow yet.
- `Result` (`Add | Cut | New`) appears only when a body already exists. On an open sketch, `Thickness` starts at `0.00 mm` (read-only `Result: Surface`), and entering a thickness makes a solid (`Result: Solid`, with a `Body: Add | Cut | New` row when another body exists).
- All closed profiles in the active sketch are extruded together as one feature (`profileId` is null). Analytic curves (lines, 3-point arcs, and full circles) are sent to the kernel (`segmentsMm`) and extruded directly with `replicad` (`lineTo`, `threePointsArcTo`, `drawSingleCircle`, and `Drawing.cut` for holes), giving exact volumes and minimal B-rep face counts (3 for a cylinder, 7 for a holed rectangle, 4 for a D-profile), while `polygonMm` stays sampled for 2D display and thickened open walls keep the sampled polygonal outline. Nested closed loops cut holes using even-odd nesting depth (depth 0 outer, 1 hole, 2 island); disjoint, overlapping, and boundary-touching loops stay separate solids fused together; a thickened open wall inside a closed profile is not a hole; and Cut with a holed profile removes only the ring.
- Preview uses the kernel `preview` lane (latest-wins). ✓ OK uses `commit` and then tessellates at `standard` quality.
- Fillet, chamfer, hole, and combine: hold lifted by the owner 2026-12-04; built from `design/solid-tools/`.

Desktop frames (drawn 2026-12-02; approved 2026-12-04 under the owner's self-approve rule): `extrude\mockups\` (extrude-01-closed-profile, extrude-02-open-sketch-thickness); sources in the `*_v2.py` there. Guesses are listed in `design\DESIGN.md` §15.
