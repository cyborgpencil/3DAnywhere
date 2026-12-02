# packages\io

File formats: the project file with versioned migrations, STL, 3MF, and the STEP glue to the kernel. Autosave and recovery storage.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `project\`, `stl\`, `threemf\`, `step\`, `storage\`, `svg\`.

_`src\storage\` is in place for step 0: browser persistence (`navigator.storage.persist()` on first launch, `persisted()`, `estimate()`), atomic temp-then-replace OPFS file backend + IndexedDB project index (with in-memory test backends), ~1 s debounced command autosave, immediate `visibilitychange` (`hidden`) snapshot flush, 10-snapshot retention cap, `QuotaExceededError` notification, and the launch/recovery controller (`Restore` / `Discard`). Full `.3da` zip export/import, STL, 3MF, and STEP come in later steps. See `ARCHITECTURE.md` in the project / repo root._
