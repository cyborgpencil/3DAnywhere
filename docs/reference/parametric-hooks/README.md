# Parametric Hooks Reference (Phase 1A + Phase 1B + Phase 2)

Status: Phase 1A + Phase 1B + Phase 2 + Square & Rectangle hook ends + live ghost callouts & plain-language tooltips built and default-ON (`paramHooks: true`, `?flag-paramHooks=0` opt-out; B&W mockups `param-hooks-sq-rect-01..06`, `param-hooks-callouts-01..06`).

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
  - `endAOpening` / `endBOpening` (`10 mm`, range `2..150 mm`): target mouth opening; widens smoothly via a tangent apex span when `opening > 2 * radius * (1 - cos(sweep)) / 2`, or gently closes inward (capped safely) when tighter.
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

## 4. Square & Rectangle Hook Ends (Built)

- **Design & mockups:** `design/param-addon/mockups/param-hooks-square-rect-spec.json` (`param-hooks-sq-rect-01..06`, B&W sketch kit, desktop `1280 × 720` and crease-safe inner screen `752 × 835`).
- **Independent per-end shape (`hookDefinition.ts`, `hookPlan.ts`, `hookRectEnd.ts`):** `End A (Top Loop)` and `End B (Bottom Loop)` each expose `endAShape` / `endBShape`: `'round'` (existing arc, default), `'square'` (`endAInnerSize` / `endBInnerSize`, `4..150 mm`, default `22 mm`), and `'rectangle'` (`endAInnerWidth` / `endBInnerWidth` default `32 mm` and `endAInnerDepth` / `endBInnerDepth` default `18 mm`, `4..150 mm`). Conditional `showWhen` hides Round-only (`Radius`, `SweepDeg`) vs Square/Rectangle (`InnerSize`, `InnerWidth`, `InnerDepth`, `CornerRadius`) fields cleanly.
- **Geometry & corner fillet (`HOOK-SQ-RECT-G1`):** Square and Rectangle ends form three straight inner sides joined by inside corner fillets (`endACornerRadius` / `endBCornerRadius`, default `2 mm`, range `0..min(innerWidth, innerDepth)/2`) so corners can be crisp (`0 mm`, exact miter outer vertex) or smoothly rounded (concentric inner/outer arcs).
- **Retained controls & stock parity (`HOOK-SQ-RECT-G2`, `HOOK-SQ-RECT-G3`):** Mouth opening (`2..150 mm`), return lip (`tip length`), tip style (`round` / `flat` cap with optional flat tip fillet), bend direction (`left` / `right`; opposite = S-Hook, same = C-Hook), and out-of-plane angle (`0..360 deg`) work on Square and Rectangle ends. Both flat rectangular bar (coplanar CCW contour & twisted shank loft + tilted end extrusions) and round wire stock (2D/3D G1-smooth centerline bends with clamped fillet radii >= `rWire + 0.25 mm` and oriented hemispherical caps) support Round, Square, and Rectangle ends, including mixed ends.
- **Backward compatibility (`HOOK-SQ-RECT-G4`):** Saved hooks and existing presets with no stored `endAShape` / `endBShape` default to `'round'`, preserving existing behavior unchanged.
- **Built-in presets (`HOOK-SQ-RECT-G5`):** Added `square-shelf-s` (`Square-over-bar / Shelf S-Hook`) and `rect-frame-c` (`Rectangular-frame C-Hook`) beside `s-hook`, `c-hook`, `j-hook`, `double-j`, and `round-s-hook`.
- **Live ghost & validation (`HOOK-SQ-RECT-G6`):** Every edit (shape, size, corner radius, opening, return lip, tip style, direction, angle, stock) refreshes the live cyan ghost preview immediately (`parametricGhostAllDefs.test.ts`); `validateSquareRectEnd` and same-side C-hook collision checks guard oversized corner radii, extreme mouth angles (`30..150 deg`), center-spine intersections (`>= 0.6 mm` clearance), and colliding return lips with clear inline validation errors while retaining the last valid ghost.

## 5. Callouts & Plain-Language Tooltips (Built)

- **Design & mockups:** `design/param-addon/mockups/param-hooks-callouts-tooltips-spec.json` (`param-hooks-callouts-01..06`, B&W sketch kit, desktop `1280 × 720` and crease-safe inner screen `752 × 835`, panel left of `fold x = 376` with `>= 44 px` touch targets, callouts clamped to `x = 392..660`).
- **Implementation:** Strictly inside `app/packages/features/param-addon/` (`hookCalloutData.ts`, `hookCalloutLayout.ts`, `HookGhostCalloutOverlay.tsx`, `ParamAddonGhostOverlay.tsx`, `hookDefinition.ts`, `paramFieldHelp.ts`, `ParamAddonFields.tsx`, `ParamAddonForm.tsx`, `ParamAddonPanel.tsx`, `paramAddon.css`) plus the app wrapper `app/packages/app/src/paramAddon/useParamAddonSession.tsx`, reusing `ParamAddonPanel`'s `viewport` and `renderOverlayWithProjector` pipeline (`LBracketGhostOverlay.tsx` + `ParamAddonLiveOverlayHost` mounted inside `ImperativeCameraProvider` so `useLiveOverlayCamera` tracks live camera frames on pan, zoom, orbit, and Top-locked Ortho moves) and `Hole` spacing dimension line/badge styling. Zero `@3da/core`, document schema, or shared architecture changes.
- **Open questions & stated guesses (`HOOK-CALLOUT-G1..G6`):**
  - `HOOK-CALLOUT-G1`: 3D viewport callouts render on the live ghost preview with short leader lines and live imperative camera re-projection.
  - `HOOK-CALLOUT-G2`: Callouts adapt dynamically to stock profile (`flat` vs `round`) and per-end shape (`round`, `square`, `rectangle`, or mixed) and update live with edits and `mm / in` units.
  - `HOOK-CALLOUT-G3`: Ephemeral `Show callouts` checkbox defaults to `ON` while configuring, toggles callouts immediately, is never persisted to the document, and leaves zero callouts on the generated solid after `Generate` or `Update & Regenerate`.
  - `HOOK-CALLOUT-G4`: Hovering, keyboard-focusing, or tapping a hook field highlights its matching viewport callout badge and leader line (staying highlighted while that field's `?` help popover is open).
  - `HOOK-CALLOUT-G5`: Every hook field, stock control, and all 7 built-in presets receive plain-language tooltip and `?` help copy, keeping the `?` badge, `~400 ms` desktop hover tooltip, keyboard focus, `~450 ms` touch long-press / tap `OptionHelpPopover`, disabled-field reason prefix, and live `mm / in` conversion.
  - `HOOK-CALLOUT-G6`: A 2D screen-space de-overlap pass clamps callout badges clear of the Configure panel, right rail, and inner-screen fold crease (`x >= 384`) so badges stay readable and never cover the hook ghost.

### Viewport Callout Anatomy Table

| Callout Label                   | Parameter Key(s)                                                    | Anchor Feature on Ghost                                      | Shown When                               |
| ------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------- |
| `Spine: <len>`                  | `centerLength`                                                      | Straight central shank midpoint along `+Y` (with span ticks) | Always                                   |
| `Thick: <t>`                    | `stockThickness`                                                    | Outer wall thickness on spine                                | `stockShape === 'flat'`                  |
| `Wire Ø: <d>`                   | `stockThickness`                                                    | Cross-section diameter on wire shank                         | `stockShape === 'round'`                 |
| `Width: <w>`                    | `stockWidth`                                                        | Oblique depth edge along `+Z` on spine                       | `stockShape === 'flat'`                  |
| `End A/B R: <r>`                | `endARadius` / `endBRadius`                                         | Inner circular bend arc apex                                 | End shape is `'round'`                   |
| `End A/B sweep: <deg>°`         | `endASweepDeg` / `endBSweepDeg`                                     | Outer curved arc near sweep endpoint                         | End shape is `'round'`                   |
| `End A/B size: <s>`             | `endAInnerSize` / `endBInnerSize`                                   | Square inner opening span                                    | End shape is `'square'`                  |
| `End A/B W: <w>`                | `endAInnerWidth` / `endBInnerWidth`                                 | Rectangle inner width span                                   | End shape is `'rectangle'`               |
| `End A/B D: <d>`                | `endAInnerDepth` / `endBInnerDepth`                                 | Rectangle inner depth span                                   | End shape is `'rectangle'`               |
| `End A/B corner R: <cr>`        | `endACornerRadius` / `endBCornerRadius`                             | Inside bend corner fillet vertex                             | End shape is `'square'` or `'rectangle'` |
| `End A/B mouth: <gap>`          | `endAOpening` / `endBOpening`                                       | Double-arrow span between hook tip and spine                 | Always                                   |
| `End A/B tip: <len> Round/Flat` | `endATipLength` / `endBTipLength` + `endATipStyle` / `endBTipStyle` | Combined tip length and end cap badge on the return lip      | Always                                   |

### Plain-Language Tooltip Copy Table (Fields & Presets)

| Key / Preset ID                         | Plain-Language Copy (mm values auto-convert when `in` mode is active)                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stockShape`                            | Choose between a flat rectangular bar (strongest printed flat on the bed) and a round circular wire profile.                                                       |
| `stockThickness`                        | Thickness of the flat bar in the hook plane, or the diameter of the round wire. Thicker stock increases load strength.                                             |
| `stockWidth`                            | Depth of the flat bar perpendicular to the hook curve (print-bed height along +Z). Disabled when Round wire is selected because wire has a circular cross-section. |
| `centerLength`                          | Straight shank length connecting the inner bends of End A and End B. Increase this to span farther between rails or hanging points.                                |
| `edgeFillet`                            | Small rounding radius applied to sharp flat-bar tip corners so edges feel smoother and snag less. Disabled when Round wire is selected.                            |
| `endAShape` / `endBShape`               | Profile shape for this loop: Round arc for rods and rings, Square for equal-sided bars or shelves, or Rectangle for wider flat frames.                             |
| `endADirection` / `endBDirection`       | Side this end bends toward at 0° rotation (Left `-X` or Right `+X`). Opposite directions make an S-hook; matching directions make a C-hook.                        |
| `endAAngleDeg` / `endBAngleDeg`         | Rotates this end loop around the center spine (0–360°) so the two hooks can face perpendicular or skewed directions for twisted hangers.                           |
| `endARadius` / `endBRadius`             | Inside bend radius of the round loop (throat diameter is 2× this value). Match or slightly exceed the rod or ring diameter it hangs over.                          |
| `endAInnerSize` / `endBInnerSize`       | Inside opening width and depth of the square loop (equal on all three inner sides). Add clearance so the hook slips over a square bar or shelf edge.               |
| `endAInnerWidth` / `endBInnerWidth`     | Inside width across the flat bottom/top of the rectangular loop, parallel to the open mouth.                                                                       |
| `endAInnerDepth` / `endBInnerDepth`     | Inside throat depth of the rectangular loop from the bend wall down toward the return lip.                                                                         |
| `endACornerRadius` / `endBCornerRadius` | Rounding radius inside the square or rectangle bend corners. Set to 0 for crisp square corners or raise it for smoother stress-relieved bends.                     |
| `endAOpening` / `endBOpening`           | Open gap between the hook tip and center spine that a bar, rod, or strap slips through. Widens or closes automatically around the bend.                            |
| `endASweepDeg` / `endBSweepDeg`         | How far the round arc wraps around (180° is a standard half-circle, 135° is an open J-hook, 90° is a shallow foot, and 270° is a tight closed loop).               |
| `endATipStyle` / `endBTipStyle`         | End cap shape on the tip of the hook: Round cap adds a smooth semicircle/hemisphere, while Flat cap leaves a crisp squared end.                                    |
| `endATipLength` / `endBTipLength`       | Straight return lip extending past the bend before the tip cap. Longer lips help keep the hook from slipping off a bar.                                            |
| Preset: `s-hook`                        | Standard flat-bar S-hook with matching 12 mm round bends facing opposite sides (180° sweep, 10 mm mouth opening, 4 mm rounded tips).                               |
| Preset: `c-hook`                        | Flat-bar C-hook with matching 12 mm round bends facing the same side (180° sweep, 10 mm mouth opening, 4 mm rounded tips).                                         |
| Preset: `j-hook`                        | Deep single-ended J-hook: wide 14 mm round hanging loop at End A and a compact 90° flat-tipped bottom foot at End B (85 mm spine).                                 |
| Preset: `double-j`                      | Symmetric open Double J-hook with opposing 135° bends, 12 mm openings, and 6 mm rounded tips for quick hang-and-lift clearance.                                    |
| Preset: `round-s-hook`                  | Round-wire S-hook swept from 6 mm circular stock with opposing 12 mm round loops and smooth hemispherical end caps.                                                |
| Preset: `square-shelf-s`                | Flat-bar S-hook with 22 mm square loops on both ends to hang flat over shelves, brackets, or square tubing (8 mm flat return lips).                                |
| Preset: `rect-frame-c`                  | Flat-bar C-hook with matching 32 × 18 mm rectangular loops facing the same side to slip around flat frames or wide rails (8 mm flat lips).                         |

### Interaction Rules

- **Desktop:** Hovering (~400 ms) or keyboard-focusing a field or preset chip shows the plain-language tooltip and highlights the matching callout on the live ghost; clicking `?` toggles `OptionHelpPopover` anchored cleanly without obscuring the hook.
- **Inner screen (`752 × 835`):** Configure panel and `OptionHelpPopover` stay strictly left of `fold x = 376` with `>= 44 px` touch targets; tapping `?` or long-pressing a field row (~450 ms) opens `OptionHelpPopover` with live `mm / in` conversion and keeps the matching callout highlighted in the right pane (`x = 392..660`).
- **Disabled fields:** Keep the disabled reason prefix first, followed by the plain-language description (`Not used for round wire. · …`).

## 6. Planned Follow-ups

- Add wall/pegboard mounting plates & counterbored holes for Parametric Hooks.
