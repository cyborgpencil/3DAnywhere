# e2e

Playwright journeys (`*.spec.ts`) and the input drivers.

- `drivers\` - the **mouse**, **touch** and **pen** drivers. Each turns a semantic step (tap here, drag from A to B) into real browser input. Pen uses the Chrome DevTools Protocol. This is the only e2e folder allowed to use raw device APIs.
- `journeys\` - one spec per tool/feature, written once and run through all three drivers by the three Playwright projects.
- `fixtures\` - small project files and expected document snapshots.

See `TESTING.md` in the project root.

_App-shell smoke test (`journeys\app-shell.spec.ts`), input drivers (`drivers\mouse.ts`, `drivers\touch.ts`, `drivers\pen.ts`), input parity journey (`journeys\input-parity.spec.ts` with `fixtures\parity-point-placer.expected.json`), Step 1 sketch & close-gap parity journeys (`journeys\sketch-rect.spec.ts`, `sketch-line.spec.ts`, `sketch-circle.spec.ts`, `sketch-arc.spec.ts`, `sketch-node.spec.ts`, `close-gap.spec.ts` with `fixtures\sketchParityDoc.ts`), launch recovery journey (`journeys\recovery.spec.ts`), and `/spike.html` smoke test (`journeys\spike-smoke.spec.ts`) are in place across all three Chromium projects. See `ARCHITECTURE.md` in the project / repo root._
