# e2e

Playwright journeys (`*.spec.ts`) and the input drivers.

- `drivers\` - the **mouse**, **touch** and **pen** drivers. Each turns a semantic step (tap here, drag from A to B) into real browser input. Pen uses the Chrome DevTools Protocol. This is the only e2e folder allowed to use raw device APIs.
- `journeys\` - one spec per tool/feature, written once and run through all three drivers by the three Playwright projects.
- `fixtures\` - small project files and expected document snapshots.

See `TESTING.md` in the project root.

_Skeleton only. No source yet; step 0 started 2026-11-28. See `ARCHITECTURE.md` in the project / repo root._
