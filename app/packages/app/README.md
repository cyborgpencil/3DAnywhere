# packages\app

The composition root: boots everything and holds the **feature manifest** (one line per feature). Nothing else. Target under 300 lines.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `manifest\`.

_PWA entry (`main.tsx`, `App.tsx`), Step 1 sketch UI controller & view-model (`useSketchAppController.ts`, `useSketchNumberPad.ts`, `sketchViewModel.ts`, `sketchOverlayBuilders.ts`), update-prompt controller (`pwaUpdate.ts`), feature manifest (`manifest\index.ts` registering Step 1 sketch tools), runtime wiring (`runtime.ts`, `runtimeHelpers.ts` with `@3da/io` storage/launch, `@3da/sketch` snap settings, and idle node controller), test/dev-only harness bridge (`testHarness.tsx`), sketch autosave & unit-level input parity tests, and the Phase 0 `/spike.html` benchmark UI (`spike\`, including the Wasm feature probe). See `ARCHITECTURE.md` in the project / repo root._
