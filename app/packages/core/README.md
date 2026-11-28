# packages\core

The document model, ids, units, commands, transactions, undo, the Tool interface and events. **Plain TypeScript: no DOM, no React, no Three.js, no kernel.** Runs in Node for tests and in workers.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `document\`, `commands\`, `tools\`, `store\`, `units\`, `events\`.

_Document model, commands, transactions, undo/redo (including session undo), tool plugin interface (`Tool`, `ToolSession`, `ToolRegistry`, `ToolManager`, test-only `DummyPointTool`), typed event emitter, store, and mm/in unit helpers are implemented. See `ARCHITECTURE.md` in the project / repo root._
