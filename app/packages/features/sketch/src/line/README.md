# sketch.line

Generated tool skeleton for `design/sketch/`.

- `params.ts` — `ParamSchema` definition for the popup and number pad.
- `state.ts` — session scratch state helpers.
- `tool.ts` — `Tool` / `ToolSession` implementation.
- `line.test.ts` — state-machine unit test using `FakeKernel` and `FakeSolver`.
- `line.golden.test.ts` — document golden and undo/redo test stub.
- `e2e/journeys/sketch-line.spec.ts` — Playwright input-parity journey stub.

Remember to register the tool in `packages/app/src/manifest` when implementing it.
