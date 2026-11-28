# app\ - 3DAnywhere code

This folder holds the code inside the repo (https://github.com/cyborgpencil/3DAnywhere), whose root is the project folder (the repo root), not `app\` (2026-11-28). Building started 2026-11-28 with step 0 (`..\DEV-WORKFLOW.md` §6).

- **Docs live one level up**, at the repo root: `ARCHITECTURE.md`, `DEV-WORKFLOW.md`, `TESTING.md`, `AGENTS.md`, `CHANGELOG.md`. Design is in `..\design\`. They are in the same repo, so nothing is copied. `AGENTS.md` here is only a short pointer to the root `AGENTS.md`. The repo has a root `.gitignore`; `.gitignore` here stays (2026-11-28).
- **Config files here:** `package.json`, `tsconfig*.json`, `eslint.config.js`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.prettierrc.json`, `.editorconfig`, `.gitignore`. Versions were checked on the npm registry on 2026-11-28.
- **Step 0 progress:** `index.html`, `public\icons\icon.svg`, `packages\core` (document model, commands, transactions, undo/redo, session undo, tool plugin interface, events, units), `packages\kernel` (`Kernel` API, protocol/lanes, rebuild helpers, `FakeKernel`), `packages\sketch` (`SketchSolver` interface, `FakeSolver`, `ToolSolverFacade`), `packages\io` (local-first storage persist hook, atomic OPFS + IndexedDB backends with in-memory test doubles, 1 s debounced + `visibilitychange` `hidden` autosave, 10-snapshot cap, quota callback, launch recovery controller), `packages\input` (Pointer Events adapter, gesture normalizer, device profiles, palm rejection, keymap stub), the UI shell (`packages\ui\src\shell` with `AppShell`, `UpdatePrompt`, `RecoveryPrompt`, and `StorageFullBanner` stub), the PWA entry and runtime wiring (`packages\app\src`), `tools\new-tool.ts` generator, and the Playwright smoke, input parity, and launch recovery suites (`e2e\drivers\`, `e2e\journeys\`) are in place; `occt-worker\`, `.3da`/STL/3MF/STEP serializers, `render\`, and feature implementations remain placeholders for upcoming steps.

| Folder      | What it is                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| `packages\` | All code, one folder per package (`core`, `sketch`, `kernel`, `io`, `render`, `input`, `ui`, `app`, `features\*`). |
| `e2e\`      | Playwright journeys and the mouse/touch/pen input drivers.                                                         |
| `tools\`    | Generators (`new-tool.ts`) and checks (`lint-boundaries.test.ts`) that are not part of the app.                    |
| `public\`   | Static files: PWA icons, and reviewed WASM files for the kernel and solver.                                        |
