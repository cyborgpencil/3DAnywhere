# Feature Array / Pattern Tool Design

Supports patterning both whole **Bodies** (`join` / `new-bodies`) and individual upstream **Features** (`Hole`, `Cut`, `Extrude` boss/intersect, `Revolve`, `Sweep`, `Loft`, `Fillet`, `Chamfer`) in **Linear**, **Grid (2D)**, and **Circular** arrangements from the Part `Pattern` tool (`part.pattern` / `Array`).

## Capabilities

1. **Target Selector (`Bodies` | `Features`):**
   - `Bodies`: duplicates/fuses whole solids (`Join` or `New bodies`).
   - `Features`: patterns one or more selected upstream features directly onto their host body, regenerating cleanly whenever any patterned feature or its parent sketch edits.
   - Auto-selects `Features` when invoked with a patternable timeline feature selected (e.g. `Hole 1`); otherwise defaults to `Bodies`.
2. **Arrangements (`Linear` | `Grid` | `Circular`):**
   - **Linear:** axis (`X` / `Y` / `Z`) or picked straight edge / face axis direction, flip, count (`2..200`), `Spacing` or `Total` span.
   - **Grid:** primary Direction 1 + secondary Direction 2 (`X` / `Y` / `Z` or picked edge/face U+V axes), independent counts (`count * count2 <= 200`), spacing or total span per direction.
   - **Circular:** axis (`X` / `Y` / `Z`, construction axis node, or picked face normal / edge), center pivot (`Body center` or `World origin`, plus picked face origin), count (`2..200`), `Total` sweep or per-step angle (`<= 360°`), flip.
3. **Parametric Timeline & Archive:**
   - Stored cleanly via optional additive fields on `LinearPatternFeature` (zero schema version break for existing projects).
   - Feature delete dependency analysis tracks `featureIds` so deleting a patterned `Hole` warns about dependent `Pattern` features.
4. **Inner Screen (`752 × 835`):**
   - Pattern card (`<= 270 px` wide) docks strictly left of the `376 px` fold crease with `>= 44 px` touch targets on segmented options, chips, flip, clear, and action buttons.

## Frames (`mockups/`)

- `feature-array-01-linear-holes-desktop.html` (`1280×720`, Built): `Features | Linear` patterning `Hole 1` (`4 × 18 mm`, `+X`).
- `feature-array-02-grid-holes-desktop.html` (`1280×720`, Built): `Features | Grid` patterning `Hole 1` (`3 × 2`, `18 mm × 16 mm`, `+X / +Y`).
- `feature-array-03-circular-holes-desktop.html` (`1280×720`, Built): `Features | Circular` patterning `Hole 1` (`6 × 360°`, `Axis Z`, `Body center`).
- `feature-array-04-inner-screen.html` (`752×835` at 3x, Built): inner-screen foldable layout with Pattern card left of `376 px` fold and `>= 44 px` touch controls.

## Stated Design Guesses (`FA1`–`FA6`)

- **FA1 (Entry & auto-target):** Keep one unified Pattern/Array panel on Part `Pattern` and right-rail `Array`; if a patternable feature (`Hole`, `Cut`, boss `Extrude`, `Fillet`, etc.) is active in timeline selection on open, default `Target` to `Features` with that feature preselected, otherwise default to `Bodies` + `Linear`.
- **FA2 (Multi-feature selection):** Allow picking one or more compatible features on the same host body so combined features (e.g. a boss `Extrude` + `Hole` + `Fillet`) can be patterned together in one step.
- **FA3 (Max instances cap):** Cap total Grid instances (`count × count2`) at `200` (preview capped at `20` copies) to stay responsive on WASM worker and mobile.
- **FA4 (Circular pivot default):** Default Circular feature & body patterns to `Body center` (bounding-box center of the host body along the chosen axis direction) with a one-tap switch to `World origin`, or exact face center when clicking a planar face.
- **FA5 (Partial outside-body warning):** If some patterned feature cutters miss the host body edges while at least one instance modifies the body, succeed and display a non-blocking warning rather than rolling back the whole array.
- **FA6 (Fillet/Chamfer matching):** Match patterned fillets/chamfers by transforming the original seed edge midpoints to each instance frame within `2.0 mm` tolerance on the updated solid.
