# Parametric Hooks Reference (Phase 1A + Phase 1B)

Status: Phase 1A + Phase 1B built behind default-OFF feature flag `paramHooks: false` (`?flag-paramHooks=1` preview).

## 1. Sources & Design Basis

- Commercial hardware and CAD hook families: flat-bar steel S-hooks (`thickness x width`), bent round-wire S/J-hooks (`wire dia`), deep hanger J-hooks, and closed-mouth utility/carabiner hooks.
- Open-source 3D-printable parametric S-hook patterns (flat print-bed orientation along `XY` so infill and perimeter loops trace continuous load paths along the bend instead of cross-layer Z shear).

## 2. Scope & Parameter Model

- **Shared Stock section:**
  - `stockShape`: `'flat'` (flat rectangular bar) or `'round'` (Phase 1B swept circular wire). When `'round'`, `stockWidth` and `edgeFillet` are disabled with an explanatory reason tooltip.
  - `stockThickness` (`6 mm`, range `2..30 mm`): in-plane bar thickness for `'flat'` or circular wire diameter for `'round'` (`Bar thickness / wire dia`).
  - `stockWidth` (`12 mm`, range `3..80 mm`): extrusion height along `+Z` (`Z = 0..stockWidth`, resting flat on the print bed, `'flat'` only).
  - `centerLength` (`80 mm`, range `20..300 mm`): straight central spine length between the End A and End B inner loop tangents.
  - `edgeFillet` (`1 mm`, range `0..8 mm`): corner rounding radius on `'flat'` tip corners (`'flat'` only).
- **Independent End A (Top Loop) & End B (Bottom Loop) sections:**
  - `endARadius` / `endBRadius` (`12 mm`, range `3..80 mm`): inner bend radius (`2x radius` throat diameter).
  - `endAOpening` / `endBOpening` (`10 mm`, range `2..80 mm`): target mouth opening; widens smoothly via a tangent apex span when `opening > 2 * radius * (1 - cos(sweep)) / 2`, or gently closes inward (capped safely) when tighter.
  - `endASweepDeg` / `endBSweepDeg` (`180 deg`, range `45..240 deg`, step `5 deg`): nominal arc sweep (`180 deg` semicircle loop, `90 deg` open foot).
  - `endATipStyle` / `endBTipStyle` (`'round' | 'flat'`): rounded semicircular/hemispherical cap vs flat end tip.
  - `endATipLength` / `endBTipLength` (`4 mm`, range `0..40 mm`): tangent extension beyond the bend before the tip cap.
- **Built-in Presets:**
  - `s-hook` (`S-Hook (standard)`): symmetric `12 mm` flat bends, `180 deg` sweep, `10 mm` opening, `4 mm` round tips.
  - `j-hook` (`J-Hook (single deep bend)`): asymmetric `85 mm` flat spine, `14 mm / 180 deg` round top loop, `8 mm / 90 deg` flat bottom foot.
  - `round-s-hook` (`Round Wire S-Hook`): symmetric `6 mm` diameter round wire, `12 mm` bends, `180 deg` sweep, `10 mm` opening, hemispherical tips.

## 3. Geometry & Watertight Invariants

- **Flat bar (`hookPlan.ts`):** Single closed counter-clockwise `XY` planar contour (`buildHookContour`) extruded cleanly along `+Z`. End B is rotated `180 deg` in-plane (`(x, y) -> (-x, -y)`), circular arc spans stay strictly `<= 90 deg` (`MAX_SUB_ARC_RAD`), and pinched tips clamp `tipLen` for `>= 0.6 mm` shank clearance (`MIN_SHANK_CLEARANCE_MM`).
- **Round wire (`hookRoundPlan.ts`, `parametricCommands.ts`):**
  - Open `XY` centerline contour (`open: true`, `buildHookSpineContour`) on an `XY` plane offset by `z = rWire` so the lowest point of the wire rests on `Z = 0`.
  - Orthogonal circular profile on an explicit `free`-source plane (`ParametricPlaneFrameSpec`) at the End B free tip, swept via `ParametricFeatureBuildSpec` `kind: 'sweep'` (`pathSketchId`, reusing Part `SweepFeature` in OCCT).
  - Ends with `tipStyle === 'round'` fuse 6-station ruled hemispherical `loft` caps (`op: 'add'`, interior anchor `t = -0.25, u = -0.35` through apex `t = 0.985`, strict sub-`rWire` entry at `t = 0` so there is no grazing outer-seam sliver at arbitrary angles). Ends with `tipStyle === 'flat'` keep crisp planar end faces from the sweep.
  - Live ghost preview (`parametricGhostSweep.ts`) generates oriented tubular prism rings along the open spine so live previews match the round-wire solid.
- Verified watertight in real OCCT (`0` open boundary edges), `Lay flat for 3D print`, binary STL export, and 3MF export across symmetric, flat/flat, round/flat, and asymmetric pinched variants.

## 4. Planned Follow-ups

- Phase 1C+: chamfered/D-profile/ribbed cross-sections, wall/pegboard mounting plates & counterbored holes, and snap-latch / anti-slip tip nibs.
