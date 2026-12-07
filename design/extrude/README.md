# design\extrude

Phase 1 Model step. Frames: `design\main-ui\mockups\main-ui-inner-v2.png`, `design\sketch\mockups\sketch-4-extrude-open-sketch-v2.png`, and `design\sketch\mockups\sketch-6-extrude-open-thicken-v1.png`. See `design\DESIGN.md` §§8 and 15 and `ARCHITECTURE.md` §18 for the decided behavior and open guesses:

- Opening Extrude from a sketch looks at default iso so the solid preview is visible.
- Default depth is `10.00 mm`; `Direction` has `One side | Both` plus a flip button (`extrude-direction-flip`); no on-canvas depth arrow yet.
- `Result` (`Add | Cut | New`) appears only when a body already exists. On an open sketch, `Thickness` starts at `0.00 mm` (read-only `Result: Surface`), and entering a thickness makes a solid (`Result: Solid`, with a `Body: Add | Cut | New` row when another body exists).
- All closed profiles in the active sketch are extruded together as one feature (`profileId` is null). Analytic curves (lines, 3-point arcs, and full circles) are sent to the kernel (`segmentsMm`) and extruded directly with `replicad` (`lineTo`, `threePointsArcTo`, `drawSingleCircle`, and `Drawing.cut` for holes), giving exact volumes and minimal B-rep face counts (3 for a cylinder, 7 for a holed rectangle, 4 for a D-profile), while `polygonMm` stays sampled for 2D display and thickened open walls keep the sampled polygonal outline. Nested closed loops cut holes using even-odd nesting depth (depth 0 outer, 1 hole, 2 island); disjoint, overlapping, and boundary-touching loops stay separate solids fused together; a thickened open wall inside a closed profile is not a hole; and Cut with a holed profile removes only the ring.
- Preview uses the kernel `preview` lane (latest-wins). ✓ OK uses `commit` and then tessellates at `standard` quality.
- Fillet, chamfer, hole, and combine: approved by the owner 2026-12-04; built from `design/solid-tools/`.

Desktop frames (drawn 2026-12-02; approved 2026-12-04 under the owner's self-approve rule; updated 2026-12-07 for Fusion-style profile & curve picking): `extrude\mockups\` (`extrude-01-closed-profile`, `extrude-02-open-sketch-thickness`, `extrude-03-profile-pick`, `extrude-04-curve-pick`); sources in `extrude_v2.py`. Guesses and Autodesk Fusion Help citations are listed in `design\DESIGN.md` §15.

- **Sketch, profile, nested-region, and open-curve selection (`extrude-03-profile-pick`, `extrude-04-curve-pick`, `inner-04-extrude-profile-pick`, 2026-12-07):**
  - Default 1-click Extrude still selects `All closed` profiles of the active/latest sketch with even-odd hole subtraction (`extrude-01`), or thickens open chains (`extrude-02`).
  - Users can switch `Sketch`, toggle `Regions: All closed | Pick`, and switch `Filter: Profiles | Curves | Faces | Bodies` to pick individual profiles (including nested inner loops separately in `Pick` mode), individual open curves (producing `curveIds` for thickened solid walls or surfaces), or target bodies/faces.
  - Picked items display a live count and removable chips (`✕`), and the source sketch remains visible in Part mode while Extrude or Revolve is open (auto-hiding on ✓ OK / ✗ Cancel per Fusion's Auto hide sketch default unless its Outliner eye was turned on).
