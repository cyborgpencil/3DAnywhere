# packages\core

The document model, ids, units, commands, transactions, undo, the Tool interface and events. **Plain TypeScript: no DOM, no React, no Three.js, no kernel.** Runs in Node for tests and in workers.

- **Public entry:** `src\index.ts` (created at step 0).
- **Subfolders:** `document\`, `commands\`, `tools\`, `store\`, `units\`, `events\`.

_Document model, commands, transactions, undo/redo (including session undo hook), typed event emitter, store, and mm/in unit helpers are implemented. `tools\` stays placeholder until the Tool interface PR. See `ARCHITECTURE.md` in the project / repo root._
