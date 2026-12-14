# packages\io

File formats: the project file with versioned migrations, STL, 3MF, and SVG. STEP files are recognized here; the kernel adapter reads and writes them. Autosave and recovery storage.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `project\`, `stl\`, `threemf\`, `svg\`, `storage\`, `images\`, `print\`, `safety\`.

_`src\storage\` is in place: browser persistence (`navigator.storage.persist()` on first launch, `persisted()`, `estimate()`), atomic temp-then-replace OPFS file backend + IndexedDB project index (with in-memory test backends), ~1 s debounced command autosave, immediate `visibilitychange` (`hidden`) snapshot flush, 10-snapshot retention cap, `QuotaExceededError` notification, and the launch/recovery controller (`Restore` / `Discard`). `.3da` pack and unpack with migrations, binary STL, 3MF, and SVG import and export are in this package. STEP is recognized by `detectImportKind`; the kernel adapter reads and writes it. See `ARCHITECTURE.md` in the project / repo root._
