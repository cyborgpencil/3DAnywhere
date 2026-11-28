# packages\features

One folder per **design feature folder**. The name matches `design\<name>\` exactly, so every feature's spec and mockups are one hop away. Features never import each other: they share logic through `core` and `sketch`, and register in `packages\app\src\manifest`.

Each tool folder inside a feature holds: `tool.ts`, `params.ts`, `state.ts`, optional `ui.tsx`, `*.test.ts` and a `journey` spec link. See `ARCHITECTURE.md` section 6.

_Skeleton only. No source yet; step 0 started 2026-11-28. See `ARCHITECTURE.md` in the project / repo root._
