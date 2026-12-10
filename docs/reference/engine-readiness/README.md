# Engine readiness (Geometry, CAM, Automation, Motion)

Engine readiness baseline across Geometry, CAM, Automation, and Motion.

| Engine | Exists | Missing | Rewrite risk | Recommendation |
| --- | --- | --- | --- | --- |
| Geometry | Replicad/OCCT worker, extrude, revolve, boolean, split, fillet, chamfer, hole, linear pattern, shell, sweep, loft, bridge | Mesh kernel | Low | Incremental feature work |
| CAM | Partial 2.5D in SVG outputs, compute worker, thin CAM Mode UI/sim scaffolding | Engine IR, tool library, full 2.5D/3D toolpaths & post | Medium (foundation, not rewrite) | See [CAM Mode](../cam-mode/README.md) |
| Automation | Plan only: undo patches, command layer, expression evaluator | Named parameters, scripting API, macros, headless runner | Unknown; high if headless | Treat as rewrite-scope (owner decision required) |
| Motion | Motion Mode (`Alt+7`, `features/motion-mode`), optional `ProjectDocument.motion` (`joints`, `tracks`, `durationSec`), tree FK (`Fixed`/`Revolute`/`Slider`), `DisplayScene` & `TimeCursorStore` | Closed-loop IK / 4-bar mates (Motion v2) | Low (bounded additive `document.motion`, Part/Sketch stay at `t = 0`) | Built v1 open-chain FK on `DisplayScene`; closed-loop solvers deferred |

## Rewrite-scope seams

- **Motion:** bounded decision recorded in `ARCHITECTURE.md`: optional `ProjectDocument.motion` stores open-chain tree FK joints and keyframe tracks; `DisplayScene` mutates body transforms in place while Part and Sketch remain canonical at `t = 0`. Closed-loop IK remains deferred.
- **Automation:** a headless runner is unverified because much app state flows through React hooks.
- Both seams require explicit owner go-ahead if scoped for implementation.

## Planned candidates

- Mesh mode, SVG mode expansion, Scan mode, Motion mode, and foundations (Display-Scene/Time-Cursor, error recovery, settings/diagnostics, perf gating).

## Sources

- [design/chunk-plan/README.md](../../../design/chunk-plan/README.md)
- [ARCHITECTURE.md](../../../ARCHITECTURE.md)
