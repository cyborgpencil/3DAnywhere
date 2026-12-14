# Wasm Phase 1 — toolchain and lean OCCT

Recorded 2026-12-14 on branch `grok/wasm-phases`. The lean build is off unless the page asks for it. The stock `replicad-opencascadejs` 1.2.1 engine stays the default and the test oracle.

## Result

The pinned image reproduces the published wasm **byte for byte**. A further `wasm-opt -Oz` pass is a little smaller. It does **not** clear the 30% size gate.

| Build | Bytes | Compared with 22,942,327 |
| --- | --- | --- |
| Stock `replicad-opencascadejs` 1.2.1 (`replicad_single.wasm`) | 22,942,327 (22.94 MB) | baseline |
| Same binding list, relinked with the pinned image (`-O3`, `-msimd128`, `-fwasm-exceptions`) | 22,942,327 | identical |
| That wasm after `wasm-opt -Oz` (the file shipped behind the flag) | 21,986,786 | 4.2% smaller |

The 30% line is 16,059,629 bytes. This run is 21,986,786 bytes, about 5.9 MB over that line.

Why: replicad 1.2.1 is already a custom OpenCascade build. Its binding list is only the symbols replicad uses, and the link flags are already native Wasm exceptions (`-fwasm-exceptions`), SIMD (`-msimd128`), and `-O3`. Relinking that list with `ghcr.io/taucad/opencascade.js:3.1.0-single-threaded` (image digest `sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b`, Emscripten 6.0.5) writes the same bytes. `wasm-opt -Oz` is the extra shrink that still keeps the same JS glue.

## Checks on this VM

STEP round trip of a 10 × 20 × 30 mm box through the `-Oz` build (`node tools/lean-occt-gate.mjs` from `app/`):

| Check | Result |
| --- | --- |
| Original volume | 6000 mm³ |
| Imported volume | 6000 mm³ |
| Relative difference | 0 (limit 1e-3) |
| Cold `init` | 187.2 ms |

The same Node boot of the stock build on this VM was 223.6 ms and 218.1 ms. The `-Oz` build was 188.8 ms and 196.1 ms. On this VM the lean cold start is not slower. A raw `BRepPrimAPI_MakeBox` also constructed on both builds.

These are Node times on the cloud VM, not a phone. The on-device cold start and the orbit-during-rebuild number are for the owner (steps below).

`npm run test:lean-occt` from `app/` points `replicad-opencascadejs` at `app/public/lean-occt/replicad_single.js` and runs the kernel package. On 2026-12-14 that was 25 files, 61 tests, all passed. The default `npm test` keeps the stock package. It still runs `leanOcctGate.test.ts`, which loads the committed lean files directly and checks the box STEP round trip.

The lean files are not in the service-worker precache (`lean-occt/**` is ignored). The stock engine is still what an offline install caches. Turning the flag on needs the lean files to be reachable at `/lean-occt/`.

## Rebuild the wasm

From the repo root, with Docker:

```
sh native/occt/build.sh
```

The script clones replicad tag `v1.2.1` (the binding YAML and wrappers; LGPL-2.1-only), runs the pinned image's `link` on `custom_build_single.yml`, then `wasm-opt -Oz`. It writes:

- `app/public/lean-occt/replicad_single.js`
- `app/public/lean-occt/replicad_single.wasm`

The link also writes `replicad_single.d.ts` next to the YAML. The script does not copy that into the app.

Normal CI and Vercel builds do not run this. They use the committed js and wasm. To save Vercel deployment storage, `app/public/lean-occt/` is excluded from Vercel production uploads via `.vercelignore` (it remains in git for local `npm run test:lean-occt` and `leanOcctGate.test.ts`; visiting `?leanOcct=1` on production falls back cleanly to `stock-fallback`).

The image tag is `ghcr.io/taucad/opencascade.js:3.1.0-single-threaded`. The script pins the digest above so a moved tag does not change the link.

## Flip the flag

Default is off.

- Add `?leanOcct=1` to the app URL to use the lean build for that visit. That query is the only switch. A stored value does not turn it on.
- Leave the query off, or set `?leanOcct=0`, and the page loads the stock `replicad-opencascadejs` kernel, the same one as today.
- The kernel worker is named `lean-occt` when the flag is on and `occt` when it is off. If `/lean-occt/replicad_single.js` fails to load, the worker reports `engine: "stock-fallback"` and uses the stock wasm.

The init result includes `engine`: `stock`, `lean`, or `stock-fallback`.

For kernel tests against the lean files:

```
cd app
npm run test:lean-occt
```

## What the owner runs on the phone

The on-device gate is not measured here. On the phone, in Chrome, with the branch preview (COOP and COEP on):

1. Open the app with `?leanOcct=1`.
2. Cold start: force-quit Chrome, open that URL again, and note the time until the view is ready. Compare with the same steps without the query (stock). The lean cold start should not be slower.
3. Orbit a part while a rebuild runs. The desktop line is orbit p95 at most 16.7 ms at 100k triangles while that rebuild runs. The `/spike` ledger (see `docs/reference/wasm-phase0/README.md`) measures orbit without a kernel rebuild. Do the rebuild check in the app with the flag on: start an extrude or other rebuild and orbit during it.
4. If the lean file does not load, the status path is the stock engine (`stock-fallback`). The comparison only counts when `engine` is `lean`.

## License

`app/public/lean-occt/LICENSE` is the LGPL-2.1 text that covers this OpenCascade build. The app's stock dependency is the same license.
