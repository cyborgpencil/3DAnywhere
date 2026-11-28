# packages\features\sketch

Design folder `design\sketch\`. Tools: node, line, rect, circle, arc, spline (as designed). Snap menu and Snap tool.

- **Tool folders (under `src\`):** `node\`, `line\`, `rect\`, `circle\`, `arc\`, `spline\`, `snap\`.

_Implemented at step 1 Part A: `node`, `line` (chaining, self-close, Option B close-gap), `rect` (2-point corner), `circle` (Center + diameter), and `arc` (3-point) with parameter schemas, session undo, state-machine + golden Vitest suites, and skipped E2E stubs (`e2e\journeys\sketch-*.spec.ts`). `snap` menu UI and Part B UI arrive next; `spline` is out of step 1. See `ARCHITECTURE.md` in the project / repo root._
