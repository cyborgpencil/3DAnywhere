# Plugins and feature editing

Technical reference covering in-repo feature module manifests, sub-element selection/editing priorities, and editability findings.

## In-repo feature manifests ("plugin refactor")

- **Architecture:** there is no third-party runtime plugin API (CSP blocks dynamic code loading). Instead, features use build-time manifests (`MODE_REGISTRY`, tool catalogs, lazy chunks per module).
- **Migration status:** new features (`bridge-tool`, `sketch` tools, `cam-mode`, `svg-outputs`, `add-plane`, `construct`, etc.) register cleanly via manifests and lazy-load chunks.

## Node, edge, and face editing priorities

- **Core editing targets:** direct movement of selected nodes/edges/faces, face push/pull, edge fillet and chamfer, parity for imported meshes alongside solids, and identical behavior across mouse, touch, and pen.
- **Technical requirements:** zoom-aware picking backed by `three-mesh-bvh` + vertex/edge/face filters, retained solid updates without full rebuilds, and re-pick prompts when upstream references break.

## Edit-solid-features audit findings

- **Most Part features already reopen and rebuild:** `Extrude`, `Revolve`, `Hole`, `Fillet`, `Chamfer`, `Boolean`, `Bridge`, `Move`, `Split`, and the other kinds in `ALL_EDITABLE_FEATURE_KINDS` reopen through `openRegisteredFeatureEdit` (`app/packages/app/src/model/featureEditRegistry.ts`).
- **Gaps identified:**
  - `Move`: closed. A solid Move reopens on the 3D gizmo (`moveGizmo.openEditMove`). Any other Move reopens through `sessions.move.openEdit`.
  - `Split`: closed. `openSplit` reopens the feature, and Body and Keep are unlocked on that edit.
- **Scope separation:** Move and Split reopen from the timeline. Making every downstream topological feature editable across complex histories stays a broader rewrite-scope design task.

## Sources

- [ARCHITECTURE.md](../../../ARCHITECTURE.md) (§6 tool registry, §19)
- [design/DESIGN.md](../../../design/DESIGN.md) (§4, §12 selection)
