# All Features Modifiable (Option B)

Reopening and modifying **every** timeline feature kind (`17` `Feature.kind` variants) and construction node (`PlaneNode`, `AxisNode`, `PointNode`) without a breaking `.3da` schema rewrite or parametric DAG overhaul (`AGENTS.md` §2).

## Scope (Option B — `E1` to `E4`)

- **`E1` — Core Commands & Unified `FeatureEditRegistry`:**
  - Single declarative `FeatureEditRegistry` replacing split dispatchers (`createFeatureEditor`, `editWorkspaceFeature`), exposing uniform `openEdit`, `editingFeatureId`, and `toolPanelState` round-trip persistence across all `17` feature kinds (`move`, `bridge`, `shell`, `draft`, `sweep`, `loft`, `circular-pattern`, `mirror-body`, `direct-edit`, etc.).
  - `replaceFeatureCommand(componentId, featureId, nextFeature)` in `@3da/core` enabling single-step undoable cross-kind mutations (`Extrude <-> Cut`, `Fillet <-> Chamfer`) preserving feature ID and timeline order, plus `sketchId` re-pick on `Extrude`/`Cut`, `updateAxisCommand`, and `updatePointCommand`.
- **`E2` — Solid Tools Live Preview, `editingFeatureId` & Multi-Face Parity:**
  - Live translucent 3D tool preview, `resolveEditingFeatureId` Timeline badge, multi-face toggle for `Shell` & `Draft`, and dynamic N-profile slot editing for `Loft` (`>= 2` profiles).
- **`E3` — Pre-Feature Rollback Edit Context & Universal Broken-Reference `Re-pick`:**
  - Prefix-memoized rollback-to-`i - 1` transient kernel rebuild during upstream edit (`Pre-feature | Full preview` toggle pill; replay downstream on OK or Esc), paired with generalized `TimelineStrip` `needsRepick` pill + inline recovery banner for missing `face` / `edge` / `body` / `plane` / `axis` / `sketch` references.
- **`E4` — Construction `Plane` / `Axis` / `Point` Editability & Inner-Screen Parity:**
  - Wire existing `updatePlaneCommand` + new `updateAxisCommand` / `updatePointCommand` into `useConstructSession` and Outliner `Edit…` row menus, keeping desktop `1280 x 720` and crease-safe inner screen (`752 x 835`, `>= 44 px` touch targets) clean.

## Frames

| Frame                              | What it shows                                                                                                                                                           | Status |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `mod-01-desktop-edit-context`      | Desktop (`1280 x 720`): `Shell 1` edit with `Pre-feature \| Full preview` toggle, translucent solid preview, `FEATURES` rolled-back downstream rows (`Rolled` step 4).  | built  |
| `mod-02-desktop-broken-ref-repick` | Desktop (`1280 x 720`): `Hole 1` broken-reference `Missing (re-pick)` badge, inline recovery prompt, `FEATURES` `WARNING` state, Outliner `Plane 1` `Edit Plane…` menu. | built  |
| `mod-03-inner-screen-edit-repick`  | Inner screen (`752 x 835` at 3x): crease-safe left-pane edit card + `Pre-feature preview` toggle, right-pane `Features` / `Re-pick` chips and `>= 44 px` touch targets. | built  |

## Open Questions & Decided Defaults (2026-12-09)

1. **Architecture scope (Option B):** Approved Option B scope (Option C full DAG + topological naming stays unapproved and deferred).
2. **Default preview while editing an upstream feature (RESOLVED-DEFAULT):** Default to **Pre-feature** (rolled back right before step `i` so occluded/later faces remain pickable), with a one-click **`Full preview`** pill toggle in the status bar.
3. **Move target re-picking (RESOLVED-DEFAULT):** Keep `Move` target selection (`targetIds` / `targetKind`) fixed when reopening an existing `Move` feature, focusing reopen on adjusting `deltaMm` and `rotationDeg` (matching the landed `Move` edit model).
4. **Destructive Sketch generators (`Image Trace`) (RESOLVED-DEFAULT):** Keep `Image Trace` as a one-shot Sketch entity generator rather than adding a new timeline `TraceFeature` (avoids changing timeline semantics / schema in Option B).
