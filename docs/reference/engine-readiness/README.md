# Engine readiness (Geometry, CAM, Automation, Motion)

Engine readiness baseline across Geometry, CAM, Automation, and Motion.

| Engine | Exists | Missing | Rewrite risk | Recommendation |
| --- | --- | --- | --- | --- |
| Geometry | Replicad/OCCT worker, extrude, revolve, boolean, split, fillet, chamfer, hole, linear pattern, shell, sweep, loft, bridge | Mesh kernel | Low | Incremental feature work |
| CAM | Partial 2.5D in SVG outputs, compute worker, thin CAM Mode UI/sim scaffolding | Engine IR, tool library, full 2.5D/3D toolpaths & post | Medium (foundation, not rewrite) | See [CAM Mode](../cam-mode/README.md) |
| Automation | Plan only: undo patches, command layer, expression evaluator | Named parameters, scripting API, macros, headless runner | Unknown; high if headless | Treat as rewrite-scope (owner decision required) |
| Motion | Design and mockups only; Assembly and Component organizing containers | Joints, poses, keyframes, time cursor, body transforms | Medium-high | Display-scene & time-cursor first, then Motion mode |

## Rewrite-scope seams

- **Motion:** no time or pose concept in the document model yet; joint storage must be decided in `ARCHITECTURE.md` first.
- **Automation:** a headless runner is unverified because much app state flows through React hooks.
- Both seams require explicit owner go-ahead if scoped for implementation.

## Planned candidates

- Mesh mode, SVG mode expansion, Scan mode, Motion mode, and foundations (Display-Scene/Time-Cursor, error recovery, settings/diagnostics, perf gating).

## Sources

- [design/chunk-plan/README.md](../../../design/chunk-plan/README.md)
- [ARCHITECTURE.md](../../../ARCHITECTURE.md)
