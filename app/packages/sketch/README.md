# packages\sketch

Pure sketch logic: entities, closed-loop detection and close-gap, snapping, dimensions, the 11 constraint types, auto-constraint policy, and the `SketchSolver` interface with `FakeSolver` and the future planegcs adapter.

- **Public entry:** `src\index.ts` (all consumers import `@3da/sketch` only).
- **Subfolders:** `geometry\`, `loops\`, `snapping\`, `dimensions\`, `constraints\`, `solver\`.

_Implemented at step 0 (`solver\`): `SketchSolver` interface, `FakeSolver`, `createToolSolverFacade`, Phase 0 `planegcsSpike`, and Vitest suites. Implemented at step 1 Part A (`geometry\`, `snapping\`, `loops\`): line/rectangle/3-point arc math, 9-type snapping engine with screen-px radius scaling, closed-profile & open-end detection, and Vitest suites. `dimensions\` and `constraints\` policy come in step 2. See `ARCHITECTURE.md` in the project / repo root._
