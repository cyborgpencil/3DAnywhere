# app\ - 3DAnywhere code

This folder holds the code inside the repo (https://github.com/cyborgpencil/3DAnywhere), whose root is the project folder (the repo root), not `app\` (2026-11-28). Building started 2026-11-28 (`..\DEV-WORKFLOW.md` §6).

- **Docs live one level up**, at the repo root: `ARCHITECTURE.md`, `DEV-WORKFLOW.md`, `TESTING.md`, `TEST-COVERAGE.md`, `AGENTS.md`, `CHANGELOG.md`. Design is in `..\design\`. They are in the same repo, so nothing is copied. `AGENTS.md` here is only a short pointer to the root `AGENTS.md`. The repo has a root `.gitignore`; `.gitignore` here stays (2026-11-28).
- **Config files here:** `package.json`, `tsconfig*.json`, `eslint.config.js`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.prettierrc.json`, `.editorconfig`, `.gitignore`. Versions were checked on the npm registry on 2026-11-28.
- **Current state:** Steps 0–7, main UI v2 shell rebuild (side rails only, bottom-right `84 px` view cube + 6-button fan, v2 dialogs, `SIZE`/`STR` sliders, pull tabs, desktop UI/UX pass), real OCCT worker (`replicad` + `replicad-opencascadejs`), `planegcs` solver, `.3da` / STL / 3MF / STEP import & export, Outliner, and the 74-test suite (`..\TEST-COVERAGE.md`) are wired. See `..\ARCHITECTURE.md` §11 for the full package breakdown.

| Folder      | What it is it for                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| `packages\` | All code, one folder per package (`core`, `sketch`, `kernel`, `io`, `render`, `input`, `ui`, `app`, `features\*`). |
| `e2e\`      | Playwright journeys and the mouse/touch/pen input drivers.                                                         |
| `tools\`    | Generators (`new-tool.ts`) and checks (`lint-boundaries.test.ts`, `check-budgets.ts`, `spike-baseline.ts`).        |
| `public\`   | Static files: PWA icons, and reviewed WASM files for the kernel and solver.                                        |
