# Parametric Enclosure Engineering & CAD Reference

Engineering rules, formulas, hardware dimensions, validation checks, and BOM counts for the **Parametric Enclosure** generator (`packages/features/param-addon/src/enclosure/`).

## Files

- [generalized-enclosure-building-guide.md](generalized-enclosure-building-guide.md) — Full reference covering sheet-goods thickness reality (`t`-everywhere rule), wood joinery (`butt`, `rabbet`, `dado`, `box`, `tabSlot`), KD hardware, carcass squaring, doors & 35 mm Euro cup hinges, passive/active vents, glazing & thermal expansion, base drawers & casters, and the Section 9 tool blueprint.
- [sources.md](sources.md) — Verified primary sources (`[V]`), general shop conventions (`[K]`), guesses/defaults (`[G]`), and catalog diagram readings (`[I]`).

## Section 9 Blueprint Summary

1. **Units & Dimension Mode:** Millimeters canonical internally (`1 in = 25.4 mm`), displaying both `mm` and `in`; `dimensionMode: 'outside' | 'inside'` (default `outside` carcass).
2. **Actual Sheet Thickness (`t`):** Presets (`23/32"` ~ `18.26 mm`, `18 mm Baltic birch`, `15/32"` ~ `11.9 mm`, `12 mm`, `19/32"` ~ `15.1 mm`, `7/32"` ~ `5.6 mm`) plus free caliper input and optional per-panel overrides (`topBottomT`, `backT`, `doorT`).
3. **Pure `params -> Panel[]` Pipeline:** Cut list, BOM summary, Section 9.4 validation (`error` blocks Generate; `warning` / `info` advise), and native 3DA multi-body solids share one single source of truth.
4. **Section 10 Defaults & Open Questions:**
   - Outside carcass dimensions as default input (`[G]`).
   - Store `mm`, display both `mm` and `in` (`[G]`).
   - `6.35 mm` (`1/4"`) router bit diameter, `0 mm` CNC kerf / `0.15 mm` laser kerf (`[G]`).
   - Blum CLIP-top 110° Euro hinge constants (`cupDia = 35`, `cupDepth = 13`, `FD_full = 11`, `FD_half = 1.5`, `C = 5`, `plateH = 0`) as editable defaults (`[V]`/`[G]`).
   - Door gasket OFF by default (30% compression when enabled); Section 10 `[G]` margins (`40 mm` / `2t+5` window rail/stile, `max(25, 1.5t)` cutout edge margin, `2 mm` / `3 mm` glazing clearance) used as editable defaults.
   - Sliding 2-panel bypass height (open question / `[G]`): uses `panelH = H_open + topGroove - 2 mm` (leaving `topGroove - bottomGroove - 2 mm = 3 mm` top engagement at `10 / 5 mm` grooves) rather than the literal `H_open + topGroove - bottomGroove - 2 mm` note, which would not reach the top groove once dropped; a `10 mm` dado groove requires `>= 20 mm` top/bottom rail thickness (or `9 / 4 mm` grooves on `18.26 mm` `23/32"` ply) to honor `<= 0.5 t`.
