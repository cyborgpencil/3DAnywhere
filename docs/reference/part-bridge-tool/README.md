# Part Bridge tool

Technical reference for the Part mode Bridge tool: builds a straight parametric solid between two picked sketch-point nodes (`v1`), plus same-body auto-Join and single-node ray-cast Support mode (`bridgeSupport`).

## Status

| Part | State |
| --- | --- |
| **Bridge v1** (two exact selected nodes across any plane, Rectangle / Round / custom sketch profile, `New body` w/ zero overshoot or `Join`, follows nodes parametrically, Timeline & Outliner `Edit feature…`) | Built and live (behind `bridgeTool` flag; Schema `9 -> 10`) |
| **Same-body bridge and Support mode** | Built and live (behind `bridgeSupport: true`, kill-switchable via `?flag-bridgeSupport=0`; additive optional Schema 10 fields) |
| **Edit-any-feature** (all Part features modifiable) | Built (`FeatureEditRegistry` reopens Bridge and Part features from Timeline and Outliner `… -> Edit feature…`) |

## v1 & exact-node design decisions

- **Nodes:** sketch points placed with snapping (`face center`, `edge midpoint`, `center`) on face planes, standard planes, offset/angle construction planes, or 3D sketches. Bridge always spans strictly between the user's exact selected points with zero proximity auto-pick onto nearby mesh vertices.
- **Profiles:** `Rectangle` (default `10 × 6 mm`), `Round` (`8 mm` dia), or custom closed sketch (centered, unscaled). Ends: `Flush`. Straight between 2 nodes in 3D.
- **Result & Join detection:** `New body` builds with zero overshoot (`endExtensionMm = 0`). `Join` enables whenever either selected node lies on or inside a built solid (`BRIDGE_SURFACE_TOL_MM = 0.15 mm` mesh surface/interior check); only body-touching ends extend inward (`0.5 mm`) so B-Rep fuse succeeds while free ends stay flush.
- **Editability & downstream parametric follow:** Re-open from Timeline (`Actions… -> Edit`) or Outliner (`… -> Edit feature…`, including bodies inside Boolean combos). Hidden node sketches remain resolvable during edit and rebuild, downstream `Boolean` features follow edits/node moves, and switching `New body -> Join` automatically updates or removes redundant downstream `union` Boolean features in one undoable batch.
- **Model:** dedicated bridge feature kind storing node sketch/point IDs; the app resolves nodes to world points and geometric body contacts (`bridgePick`, lazy `bridgeMeshCheck`) and passes geometry inputs to the kernel, preserving kernel/sketch separation.

## Same-body and Support update (built)

- **Same body:** auto-detected when both nodes belong to the same body (`Same body detected`); `Join (auto)` preselected, `New body` still offered.
- **Feature kind:** extends `BridgeFeature` with `mode` (`two-nodes` | `support`) and additive optional fields (`direction`, `breakawayGapMm`, `contactEnd`, optional `nodeB`).
- **Support:** casts straight down (`-Z`) by default with a Direction selector (`-z`/`+z`/`-x`/`+x`/`-y`/`+y`), lands on the first face hit by a kernel ray cast (`castBridgeSupportRay`) at rebuild, fuses by default with an optional non-zero breakaway gap (`0.2 mm` toggle default), and offers contact ends (`None`, `Taper`, `Foot`). For multiple supports, apply `Pattern` to a breakaway support body.
- **Self-intersection:** shows confirmation modal (`Bridge passes through <bodyName>`) with `Keep (fuse anyway)`, `Flip direction` (Support only), and `Cancel` (focused by default).
- **Scope note:** does not require a broad rewrite; avoids storing brittle topological face IDs or pattern-of-features dependencies.

## Sources

- [design/bridge-tool/README.md](../../../design/bridge-tool/README.md) (`bridge-01..13`)
- [design/DESIGN.md](../../../design/DESIGN.md) §15 (`Bridge tool`)
