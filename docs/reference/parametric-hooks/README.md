# Parametric Hooks Reference (Phase 1A + Phase 1B + Phase 2)

Status: Phase 1A + Phase 1B + Phase 2 built behind default-OFF feature flag `paramHooks: false` (`?flag-paramHooks=1` preview).

## 1. Sources & Design Basis

- Commercial hardware and CAD hook families: flat-bar steel S-hooks (`thickness x width`), bent round-wire S/J/C-hooks (`wire dia`), deep hanger J-hooks, twisted-eyelet S-hooks, and closed-mouth utility/carabiner hooks.
- Open-source 3D-printable parametric S/C-hook patterns (flat print-bed orientation along `XY` when coplanar so infill and perimeter loops trace continuous load paths along the bend instead of cross-layer Z shear; `Lay flat for 3D print` rotates tilted 3D configurations onto their largest stable face on STL/3MF export).

## 2. Scope & Parameter Model

- **Shared Stock section:**
  - `stockShape`: `'flat'` (flat rectangular bar) or `'round'` (Phase 1B swept circular wire). When `'round'`, `stockWidth` and `edgeFillet` are disabled with an explanatory reason tooltip.
  - `stockThickness` (`6 mm`, range `2..30 mm`): in-plane bar thickness for `'flat'` or circular wire diameter for `'round'` (`Bar thickness / wire dia`).
  - `stockWidth` (`12 mm`, range `3..80 mm`): extrusion height along `+Z` (`Z = 0..stockWidth`, resting flat on the print bed, `'flat'` only).
  - `centerLength` (`80 mm`, range `20..300 mm`): straight central spine length between the End A and End B inner loop tangents.
  - `edgeFillet` (`1 mm`, range `0..8 mm`): corner rounding radius on `'flat'` tip corners (`'flat'` only).
- **Independent End A (Top Loop) & End B (Bottom Loop) sections:**
  - `endADirection` / `endBDirection` (`'left'` / `'right'`, defaults `'left'` on End A and `'right'` on End B): bend direction in the unrotated `XY` plane (`Left (-X)` vs `Right (+X)`). Opposite directions produce an `S-Hook`; matching directions produce a `C-Hook`.
  - `endAAngleDeg` / `endBAngleDeg` (`0 deg`, range `0..360 deg`, step `5 deg`, synced slider + numeric input): independent rotation of that end's bend plane around the central spine axis (`+Y`).
  - `endARadius` / `endBRadius` (`12 mm`, range `3..80 mm`): inner bend radius (`2x radius` throat diameter).
  - `endAOpening` / `endBOpening` (`10 mm`, range `2..80 mm`): target mouth opening; widens smoothly via a tangent apex span when `opening > 2 * radius * (1 - cos(sweep)) / 2`, or gently closes inward (capped safely) when tighter.
  - `endASweepDeg` / `endBSweepDeg` (`180 deg`, range `20..270 deg`, step `5 deg`): nominal arc sweep (`180 deg` semicircle loop, `135 deg` deep J, `90 deg` open foot, `270 deg` tight closed loop).
  - `endATipStyle` / `endBTipStyle` (`'round' | 'flat'`): rounded semicircular/hemispherical cap vs flat end tip.
  - `endATipLength` / `endBTipLength` (`4 mm`, range `0..40 mm`): tangent extension beyond the bend before the tip cap.
- **Built-in Presets:**
  - `s-hook` (`S-Hook (standard)`): symmetric `12 mm` flat bends (`left` / `right`, `0 deg` angles), `180 deg` sweep, `10 mm` opening, `4 mm` round tips.
  - `c-hook` (`C-Hook`): symmetric `12 mm` flat bends both facing `left` (`0 deg` angles), `180 deg` sweep, `10 mm` opening, `4 mm` round tips.
  - `j-hook` (`J-Hook (single deep bend)`): asymmetric `85 mm` flat spine, `14 mm / 180 deg` round top loop (`left`), `8 mm / 90 deg` flat bottom foot (`right`).
  - `double-j` (`Double J-Hook`): symmetric `85 mm` flat spine, `12 mm / 135 deg` opposing open bends (`left` / `right`), `12 mm` opening, `6 mm` round tips.
  - `round-s-hook` (`Round Wire S-Hook`): symmetric `6 mm` diameter round wire, `12 mm` bends (`left` / `right`), `180 deg` sweep, `10 mm` opening, hemispherical tips.

## 3. Geometry & Watertight Invariants

- **Flat bar coplanar (`hookPlan.ts`):** When effective end angles `(end.angleDeg + (direction === 'right' ? 180 : 0)) % 360` are both `{0, 180}` deg, emits a single closed CCW `XY` planar contour (`buildHookContour`, reversing mirrored contours cleanly to keep CCW orientation) extruded `+Z` with `<= 90 deg` sub-arcs (`MAX_SUB_ARC_RAD`) and `>= 0.6 mm` pinched shank clearance (`MIN_SHANK_CLEARANCE_MM`).
- **Flat bar out-of-plane (`hookPlan.ts`):** When both ends share an oblique angle, extrudes a single closed contour on one tilted free frame; when ends differ in angle, lofts a ruled twisted rectangular shank (flat shoulders at both ends, `<= 15 deg` step twist stations along `Y` taking the shortest `±90 deg` symmetry angle) and unions (`op: 'add'`) the tilted End A and End B extrusions using full-precision orthogonal frames.
- **Round wire (`hookRoundPlan.ts`, `parametricSketchShapes.ts`, `parametricCommands.ts`):**
  - When coplanar, sweeps an orthogonal circular profile along an open `XY` centerline contour (`open: true`, offset `z = rWire`). When either end is rotated out-of-plane, emits a continuous `space: '3d'` open contour (`z` coordinates directly on contour points rotated around `+Y`) swept in one `SweepFeature` (`kind: 'sweep'`).
  - Ends with `tipStyle === 'round'` fuse 6-station ruled hemispherical `loft` caps (`op: 'add'`, oriented along each end's 3D tip tangent, interior anchor `t = -0.25` through apex `t = 0.985`, sub-`rWire` `t = 0` neck). Ends with `tipStyle === 'flat'` keep crisp planar sweep faces.
  - Live ghost preview (`parametricGhostSweep.ts`) uses 3D 3-point arc sampling and parallel-transport ring framing along 3D curves so twisted round-wire hooks preview accurately without invoking OCCT.
- Verified watertight in real OCCT (`0` open boundary edges), `Lay flat for 3D print`, binary STL export, and 3MF export across `C-Hook`, `Double J`, `0/90 deg`, oblique `30/75 deg`, `270/20 deg` sweeps, and twisted 3D round-wire variants.

## 4. Planned Follow-ups

- Enable `paramHooks: true` by default in a follow-up rollout once verified end-to-end; later add wall/pegboard mounting plates & counterbored holes.
