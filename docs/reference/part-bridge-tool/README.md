# Part Bridge tool

Technical reference for the Part mode Bridge tool: builds a straight parametric solid between two picked sketch-point nodes (`v1`), plus same-body auto-Join and single-node ray-cast Support mode (`bridgeSupport`).

## Status

| Part | State |
| --- | --- |
| **Bridge v1** (two nodes, Rectangle / Round / custom sketch profile, `New body` or `Join both bodies`, follows nodes parametrically, re-editable) | Built and live (PR #223, Deploy 125, behind `bridgeTool` flag; Schema `9 -> 10`) |
| **Same-body bridge and Support mode** | Built and live (behind `bridgeSupport: true`, kill-switchable via `?flag-bridgeSupport=0`; additive optional Schema 10 fields) |
| **Edit-any-feature** (all Part features modifiable) | Separate scope (most features reopen; Move and Split edit fix tracked separately from broader rewrite) |

## v1 design decisions

- **Nodes:** sketch points placed with snapping (`face center`, `edge midpoint`, `center`).
- **Profiles:** `Rectangle` (default `10 × 6 mm`), `Round` (`8 mm` dia), or custom closed sketch (centered, unscaled). Ends: `Flush` (`v1` only). Straight between 2 nodes in 3D.
- **Result:** user picks `New body` or `Join both bodies` (neither preselected on create); parametric follow across body moves, plane shifts, and node drags. Button sits on the Part left rail (`order: 65`).
- **Model:** dedicated bridge feature kind storing node sketch/point IDs; the app resolves nodes to world points and passes geometry inputs to the kernel, preserving kernel/sketch separation.

## Same-body and Support update (built)

- **Same body:** auto-detected when both nodes belong to the same body (`Same body detected`); `Join (auto)` preselected, `New body` still offered.
- **Feature kind:** extends `BridgeFeature` with `mode` (`two-nodes` | `support`) and additive optional fields (`direction`, `breakawayGapMm`, `contactEnd`, optional `nodeB`).
- **Support:** casts straight down (`-Z`) by default with a Direction selector (`-z`/`+z`/`-x`/`+x`/`-y`/`+y`), lands on the first face hit by a kernel ray cast (`castBridgeSupportRay`) at rebuild, fuses by default with an optional non-zero breakaway gap (`0.2 mm` toggle default), and offers contact ends (`None`, `Taper`, `Foot`). For multiple supports, apply `Pattern` to a breakaway support body.
- **Self-intersection:** shows confirmation modal (`Bridge passes through <bodyName>`) with `Keep (fuse anyway)`, `Flip direction` (Support only), and `Cancel` (focused by default).
- **Scope note:** does not require a broad rewrite; avoids storing brittle topological face IDs or pattern-of-features dependencies.

## Sources

- [design/bridge-tool/README.md](../../../design/bridge-tool/README.md) (`bridge-01..13`)
- [design/DESIGN.md](../../../design/DESIGN.md) §15 (`Bridge tool`)
