# Third-party notices - 3DAnywhere

3DAnywhere's own code is MIT. See `LICENSE` at the repository root.

LGPL libraries are loaded as **separate, swappable WASM modules** (Vite `?url` assets, not compiled into the main JavaScript bundle). Their licence texts, versions, and source pointers are below. You may replace a module by upgrading the npm package or by swapping the corresponding `.wasm` asset and keeping the kernel adapter's API.

## OpenCascade (via `replicad-opencascadejs`)

- Package: `replicad-opencascadejs@1.2.1`
- Licence: LGPL-2.1-only (text in `licenses/LGPL-2.1.txt`)
- Source: https://github.com/sgenoud/replicad
- Used for: B-rep kernel (extrude, cut, tessellation, STEP import/export)

## planegcs

- Package: `@salusoft89/planegcs@1.3.0`
- Licence: LGPL-2.1 (text in `licenses/LGPL-2.1.txt`; npm also lists LGPL-2.0-or-later)
- Source: https://github.com/salusoft89/planegcs
- Used for: 2D sketch constraint solver

## replicad

- Package: `replicad@1.2.1`
- Licence: MIT (text in `licenses/replicad-MIT.txt`)
- Source: https://github.com/sgenoud/replicad
- Used for: TypeScript API over the OpenCascade WASM module

## clipper2-ts

- Package: `clipper2-ts@3.0.0`
- Licence: BSL-1.0 (https://www.boost.org/LICENSE_1_0.txt)
- Source: https://github.com/countertype/clipper2-ts
- Used for: 2D path offsetting (Stroke to outline)

## Other MIT (and similar) runtime libraries

Pinned versions live in `app/package.json`. Notable runtime libraries: `three@0.187.0` (MIT), `fflate@0.8.3` (MIT), `three-mesh-bvh 0.10.0` (MIT, picking), `vite-plugin-pwa` / Workbox (MIT). A full list is in the lockfile.

OpenCascade 8.0's exact upstream licence terms were not independently re-checked beyond the npm package's LGPL-2.1 text. This is not legal advice.
