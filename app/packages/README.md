# packages/

One folder per package. Each package has a `src/index.ts` public entry (the only thing other packages may import, as `@3da/<name>`). Dependency direction and the rules are in `ARCHITECTURE.md` sections 4 and 9.

| Package    | What it holds                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| `app`      | Composition root: feature manifest, mode registry, and screen wiring. The only package that imports features. |
| `compute`  | Off-thread job manager: lanes, progress, cancel, and a result cache.                                          |
| `core`     | Document model, commands, undo, tools, and units. Plain TypeScript.                                           |
| `features` | One folder per design folder under `design/<name>/`. Features never import each other.                        |
| `input`    | Pointer Events, gestures, device profiles, and the keymap.                                                    |
| `io`       | Project file, migrations, autosave, and STL, 3MF, STEP, and SVG codecs.                                       |
| `kernel`   | Kernel adapter, worker protocol, and the OpenCascade worker.                                                  |
| `mesh`     | Polygon-mesh data and topology. No Three.js, React, DOM, or OpenCascade.                                      |
| `render`   | Retained Three.js scene, camera, gizmos, and picking.                                                         |
| `sketch`   | Sketch geometry, snapping, constraints, and the solver adapter.                                               |
| `ui`       | React shell: rails, panels, dialogs, and canvas overlays.                                                     |

These packages are built. Folder layout: `ARCHITECTURE.md` §11.
