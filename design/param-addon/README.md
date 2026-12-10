# Parametric Objects Addon

Additive, lazy-loaded parametric object generator (`packages/features/param-addon`, gated behind `paramAddon`) enabling users to pick a template (built-in or custom saved definition), configure typed parameters, generate multi-body native 3DA geometry (`PlaneNode` + `SketchNode` + `ExtrudeFeature` / `CutFeature`) in one atomic undoable command, and edit parameters later to regenerate an instance cleanly in place.

## Frames

| Frame                                        | Description                                                                                                                                                                                                                      | Status |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `param-addon-01-desktop-picker.png`          | Desktop (`1280 × 720`): Part mode `More › Parametric objects…` opening the Object Library picker (`Parametric Case with Inserts`, `Parametric Organizer Bin`, custom definitions) & `In Project` tab.                            | built  |
| `param-addon-02-desktop-form-generated.png`  | Desktop (`1280 × 720`): Parameter form for `Parametric Case with Inserts` with quick presets (`Compact 2×2`, `Heavy-Wall 3×2`, `Slim 4-Slot`), numeric parameters, build-plate fit summary, `Generate`, and live 3-body preview. | built  |
| `param-addon-03-desktop-edit-regenerate.png` | Desktop (`1280 × 720`): Editing an existing parametric instance in place (`Editing` badge, updated `3×2` Heavy-Wall dimensions, `Save as definition` + `Update & Regenerate`).                                                   | built  |
| `param-addon-04-inner-screen.png`            | Inner screen (`752 × 835` at 3x): crease-safe left-pane card (`<= 350 px` clear of the `376 px` fold) with `>= 44 px` touch targets.                                                                                             | built  |

## Decided Defaults & Open Questions (RESOLVED 2026-12-10)

1. **Additive storage with zero schema bump (PA1, RESOLVED):** Store generated instance metadata (`ParametricObjectInstance`) under optional `ProjectDocument.parametricObjects?: readonly ParametricObjectInstance[]` keeping `CURRENT_SCHEMA_VERSION = 13`. Older versions ignore it harmlessly; `.3da` archive validation checks every field when present.
2. **Entry point & discoverability (PA2, RESOLVED):** Expose `Parametric objects…` in Part mode's `More` flyout (`partMoreItems`) and in `Ctrl+K` Command Search (`tool.paramAddon`), behind default-ON `paramAddon` feature flag (`?flag-paramAddon=0` to disable).
3. **Pure-TS safe expression evaluator (PA3, RESOLVED):** Custom declarative templates (`ops` with arithmetic expressions like `(L - 2 * t_wall - clearance)`) are evaluated via a dependency-free recursive-descent parser in TypeScript — zero `eval` / `new Function`, 100% CSP-compliant and offline-ready.
4. **Local custom definitions library (PA4, RESOLVED):** Users can save any customized parameter set / template to `localStorage` (`3da.paramAddon.definitions.v1`) and export/import portable JSON definitions without any cloud account.
5. **Single-undo in-place regeneration (PA5, RESOLVED):** Creating or updating an instance commits as one atomic undo step (`applyParametricObjectCommand`); updating replaces only the instance's owned planes, sketches, and features in timeline order without disturbing unrelated user bodies or features.
6. **First-class built-in template (PA6, RESOLVED):** Ship `Parametric Case with Inserts` (3-body flat-plated single-nozzle FDM case base + rear hinge lug + front latch tab + customizable `cols × rows` insert tray + recessed lid) and `Parametric Organizer Bin` as ready-to-use built-in generators.
