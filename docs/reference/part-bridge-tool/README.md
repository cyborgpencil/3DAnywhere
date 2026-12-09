# Part Bridge tool

Technical reference for the Part mode Bridge tool: builds a straight parametric solid between two picked sketch-point nodes (`v1`), plus the planned same-body and Support update.

## Status

| Part | State |
| --- | --- |
| **Bridge v1** (two nodes, Rectangle / Round / custom sketch profile, `New body` or `Join both bodies`, follows nodes parametrically, re-editable) | Built and live (PR #223, Deploy 125, behind `bridgeTool` flag; Schema `9 -> 10`) |
| **Same-body bridge and Support mode** | Planned update |
| **Edit-any-feature** (all Part features modifiable) | Separate scope (most features reopen; Move and Split edit fix tracked separately from broader rewrite) |

## v1 design decisions

- **Nodes:** sketch points placed with snapping (`face center`, `edge midpoint`, `center`).
- **Profiles:** `Rectangle` (default `10 × 6 mm`), `Round` (`8 mm` dia), or custom closed sketch (centered, unscaled). Ends: `Flush` (`v1` only). Straight between 2 nodes in 3D.
- **Result:** user picks `New body` or `Join both bodies` (neither preselected on create); parametric follow across body moves, plane shifts, and node drags. Button sits on the Part left rail (`order: 65`).
- **Model:** dedicated bridge feature kind storing node sketch/point IDs; the app resolves nodes to world points and passes geometry inputs to the kernel, preserving kernel/sketch separation.

## Same-body and Support update (planned defaults)

- **Same body:** auto-detected when both nodes belong to the same body; `Join` preselected, `New body` still offered.
- **Feature kind:** extends the bridge feature with a `Mode` selector (`Two nodes` | `Support`) using additive optional fields.
- **Support:** casts straight down (`-Z`) by default with a Direction control, lands on the first face hit by a kernel ray cast at rebuild, fuses by default with an optional non-zero breakaway gap (`0.2 mm` default guess), and offers contact ends (`None`, `Taper`, `Foot`).
- **Self-intersection:** shows warning with `Keep`, `Flip direction`, and `Cancel`.
- **Scope note:** does not require a broad rewrite; avoids storing brittle topological face IDs or pattern-of-features dependencies.

## Sources

- [design/bridge-tool/README.md](../../../design/bridge-tool/README.md) (`bridge-01..08`)
- [design/DESIGN.md](../../../design/DESIGN.md) §15 (`Bridge tool`)
