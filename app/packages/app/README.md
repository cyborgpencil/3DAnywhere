# packages\app

The composition root: boots everything and holds the **feature manifest** (one line per feature). Nothing else. Target under 300 lines.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `manifest\`.

_PWA entry (`main.tsx`, `App.tsx`), update-prompt controller (`pwaUpdate.ts` wired to `launch.saveBeforeReload`), runtime wiring (`runtime.ts` with `@3da/io` storage and launch recovery), test/dev-only harness bridge (`testHarness.tsx`), and the Phase 0 `/spike.html` benchmark UI (`spike/`) are in place; feature manifest wiring comes in later steps. See `ARCHITECTURE.md` in the project / repo root._
