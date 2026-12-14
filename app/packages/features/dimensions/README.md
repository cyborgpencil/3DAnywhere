# packages\features\dimensions

Design folder `design\dimensions\`. Dimension tool, typed X/Y locks, reference dimensions, over-constraint flow (conflict highlighted, ✓ greyed out until resolved, ✗ Cancel drops it).

- **Tool folders (under `src\`):** `dimension\`, `over-constraint\`.

_The dimension tool (`tool.ts`, `params.ts`, `state.ts`), driving and reference dimensions, reference targets, and the over-constraint edit path (`over-constraint\editDimension.ts`) are in source, with Vitest and golden tests. See `ARCHITECTURE.md` in the project / repo root._
