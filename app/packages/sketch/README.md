# packages\sketch

Pure sketch logic: entities, closed-loop detection and close-gap, snapping, dimensions, the 11 constraint types, auto-constraint policy, and the `SketchSolver` interface with `FakeSolver` and the future planegcs adapter.

- **Public entry:** `src\index.ts` (all consumers import `@3da/sketch` only).
- **Subfolders:** `geometry\`, `loops\`, `snapping\`, `dimensions\`, `constraints\`, `solver\`.

_Implemented at step 0 (`solver\`): `SketchSolver` interface (`solve()` returning positions, DOF, and conflicts), `FakeSolver`, `createToolSolverFacade`, Phase 0 `planegcsSpike` (`@salusoft89/planegcs`), and Vitest suites covering solved, under-constrained, conflict, and real-WASM rectangle cases. Other subfolders remain placeholders for steps 1–2. See `ARCHITECTURE.md` in the project / repo root._
