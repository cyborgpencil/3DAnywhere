# Wasm Phase 0 — measure and prep

Recorded 2026-12-14 on branch `grok/wasm-phases`. This note keeps the 2026-12-13 capability probe and adds the frame-time ledger, the CPU hot-path ranking, and the gate note.

The frame times below were taken on this cloud VM with headless Chromium and SwiftShader (software WebGL). They are not phone data and not a desktop GPU. Use them to see how the harness behaves. The owner's device run is the gate.

## Time

Wall clock on this pass, UTC:

| Step | What | Time |
| --- | --- | --- |
| 0 | Capability probe and COOP/COEP (already on `main`; see below) | 2026-12-13 |
| A | Frame-time ledger on `/spike`, unit test, desktop smoke | about 15 min of build and test, then a 2.1 min gesture run |
| A | CPU hot-path ranking (`npm run perf:hotpaths`) | about 4 s of measured work |
| A | This note | after those runs |

The 5-minute sustained orbit was not run on the VM. The button is on `/spike`. Software WebGL for five minutes would not be a device number.

## 1. Wasm feature probe

`/spike` (and `/spike.html`) shows a **Wasm features** card and copies the same values into the result JSON as `wasmFeatures`. The probe only reads support. It does not compile the kernel or change the renderer.

| Feature | Meaning |
| --- | --- |
| Wasm | `WebAssembly.validate` accepts an empty module |
| SIMD | `WebAssembly.validate` accepts a v128 module |
| Threads (SharedArrayBuffer) | `new SharedArrayBuffer(8)` succeeds |
| Cross-Origin Isolated | `crossOriginIsolated` |
| WebGPU | `'gpu' in navigator` |
| WebGL2 | `canvas.getContext('webgl2')` returns a context |

Measured on headless Chromium (Chrome for Testing 159) against the Vite preview server, which sends the same COOP and COEP values as `app/vercel.json`. Result of `e2e/journeys/isolation-headers.spec.ts`:

| Feature | Supported |
| --- | --- |
| Wasm | yes |
| SIMD | yes |
| Threads (SharedArrayBuffer) | yes |
| Cross-Origin Isolated | yes |
| WebGPU | yes |
| WebGL2 | yes |

This is one headless desktop browser, not a phone. Unit coverage is `app/packages/app/src/spike/wasmProbe.test.ts` (5 tests).

## 2. Cross-origin isolation

Required headers, from `app/vercel.json` and the Vite dev and preview servers:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

`app/e2e/journeys/isolation-headers.spec.ts` (desktop-mouse only) checks both. Run from `app/`:

```
npx playwright test e2e/journeys/isolation-headers.spec.ts --project=desktop-mouse
```

Result on 2026-12-13 (2 passed):

| Response | COOP | COEP |
| --- | --- | --- |
| Online navigation of `/` (no service worker yet) | `same-origin` | `require-corp` |
| Precached `index.html` in the Cache API | `same-origin` | `require-corp` |
| A precached script in the Cache API | `same-origin` | `require-corp` |
| Offline reload of `/`, served by the service worker | `same-origin` | `require-corp` |
| Offline `fetch` of `index.html` and that script through the service worker (both HTTP 200) | `same-origin` | `require-corp` |

After the offline reload, `navigator.serviceWorker.controller` was set and `crossOriginIsolated` was true.

`/spike.html` is left out of the service-worker precache, so the offline check is the installed app shell (`/`), not the spike page. The spike probe above ran online, where the preview server sent the same headers.

## 3. Frame-time ledger

`/spike` has a **Frame-time ledger** card. **Run gesture ledger** draws one indexed sphere with the app's solid material and runs orbit, pan, and zoom at 10k, 50k, 100k, and 500k triangles. Each gesture keeps 90 frames after 3 warmup frames, or stops at 20 s. **Run 5-minute sustain** orbits a 100k triangle sphere for 5 minutes. Esc or **Stop** ends the run and keeps the rows collected so far.

A frame slower than 16.7 ms counts as dropped. The drawing buffer matches the browser window, with the device pixel ratio capped at 3. Copy **JSON** or **CSV**. Nothing is uploaded.

The desktop smoke (`app/e2e/journeys/frame-ledger.spec.ts`) opens `/spike?frameLedger=smoke` and checks that a short orbit writes p50, p95, p99, and a dropped-frame percentage. The full run is `npm run perf:ledger` from `app/` (writes `app/perf-results/frame-ledger.json`, not part of default CI).

### Ledger template

JSON (`kind` is always `frame-time-ledger`):

```json
{
  "kind": "frame-time-ledger",
  "frameBudgetMs": 16.7,
  "softwareRenderer": false,
  "renderer": "GPU name from the browser",
  "pixelRatio": 1,
  "pixelRatioUsed": 1,
  "bufferWidth": 1280,
  "bufferHeight": 720,
  "warmupFrames": 3,
  "rows": [
    {
      "triangles": 10000,
      "gesture": "orbit",
      "frames": 90,
      "p50Ms": 0,
      "p95Ms": 0,
      "p99Ms": 0,
      "maxMs": 0,
      "droppedFramePct": 0,
      "longTasks": 0,
      "longTaskTotalMs": 0,
      "meshBuildMs": 0,
      "timedOut": false,
      "longTaskSupported": true
    }
  ],
  "sustained": null
}
```

`gesture` is `orbit`, `pan`, or `zoom`. `sustained` is the same row shape when the 5-minute run has finished, otherwise `null`. `droppedFramePct` is the share of frames over 16.7 ms.

CSV header:

```
section,triangles,gesture,frames,p50Ms,p95Ms,p99Ms,maxMs,droppedFramePct,longTasks,longTaskTotalMs,meshBuildMs,timedOut,longTaskSupported
```

`section` is `gesture` or `sustained`.

### VM gesture run (SwiftShader, not a device)

Headless Chromium, software WebGL, buffer 1280×720, pixel ratio 1, 2026-12-14. Every 500k gesture hit the 20 s cap (`timedOut: yes`). Mesh build is once per triangle count (EdgesGeometry walk included).

| Triangles | Gesture | Frames | p50 ms | p95 ms | p99 ms | Dropped % | Long tasks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10k | orbit | 90 | 33.33 | 33.34 | 33.34 | 65.56 | 1 |
| 10k | pan | 90 | 33.33 | 33.34 | 33.34 | 62.22 | 0 |
| 10k | zoom | 90 | 49.99 | 50.01 | 66.66 | 97.78 | 16 |
| 50k | orbit | 90 | 66.66 | 66.67 | 83.33 | 100 | 94 |
| 50k | pan | 90 | 66.66 | 83.33 | 99.99 | 100 | 94 |
| 50k | zoom | 90 | 66.67 | 116.67 | 233.32 | 100 | 93 |
| 100k | orbit | 90 | 100 | 216.66 | 316.65 | 100 | 93 |
| 100k | pan | 90 | 100 | 116.67 | 133.33 | 100 | 93 |
| 100k | zoom | 90 | 100 | 149.99 | 183.32 | 100 | 93 |
| 500k | orbit | 56 | 333.32 | 349.99 | 399.98 | 100 | 60 |
| 500k | pan | 52 | 333.32 | 466.65 | 466.65 | 100 | 56 |
| 500k | zoom | 52 | 333.33 | 449.98 | 483.31 | 100 | 55 |

Mesh build: 27 ms at 10k, 94 ms at 50k, 212 ms at 100k, 1106 ms at 500k.

At 100k, orbit p95 is 216.66 ms. That is about 13 times the 16.7 ms desktop target. It is a SwiftShader number. Do not treat it as the phone or the desktop GPU.

## 4. Hot-path ranking (CPU on this VM)

`npm run perf:hotpaths` from `app/` writes `app/perf-results/hot-paths.json`. Node and jsdom, three samples unless noted. Not WebGL, and not a phone.

| Rank | Path | Median | p95 | What was measured |
| --- | --- | --- | --- | --- |
| 1 | Edges | 508.38 ms | 510.07 ms | `EdgesGeometry` at 30° on a smooth 209,764-triangle sphere. The walk found 0 crease vertices. |
| 2 | CAM | 167.81 ms | 208.04 ms | Stock sim, 240,100 triangles, 32×32 heightfield, 2 feed moves |
| 3 | Scan | 71.44 ms | 71.44 ms | Voxel decimate, 200,000 points down to about 20k |
| 4 | Scan | 34.54 ms | 34.54 ms | SDF reconstruct, 6,000 points, depth 4, one sample |
| 5 | Blocked drag | 8.76 ms | 9.82 ms | Exact blocked-drag search, 245 sketch entities |
| 6 | Blocked drag | 2.51 ms | 2.74 ms | Exact blocked-drag search, 96 sketch entities |
| 7 | Edges, indexed | 0.02 ms | 0.03 ms | 4 prepared edge vertices, no triangle walk |

Reading: the EdgesGeometry walk is the slow CPU path here, and the prepared-edge path is already about 0.02 ms. CAM over 200k triangles is next, then scan decimate. Blocked drag at 245 entities stays under one 16.7 ms frame on this VM (median 8.76 ms, p95 9.82 ms).

## 5. Gate note

Desktop target: orbit, pan, and zoom p95 at most 16.7 ms at 100k triangles. Inner-screen target is still a guess (30 fps at 50k) until a real device run.

**Unknown until the device run.** This VM's SwiftShader frames miss 16.7 ms by more than 2× from 50k upward. That does not show a path that cannot be fixed in TypeScript. It shows software WebGL.

On the CPU ranking, EdgesGeometry misses a frame by about 30×, and the existing indexed edge path removes that cost (0.02 ms) when edge positions are supplied. CAM and scan are TypeScript and are slower than one frame on this VM; nothing in this run shows they cannot be fixed in TypeScript. Blocked drag does not miss the frame budget by 2× on this VM.

The owner runs the ledger on the phone and on a desktop GPU before anyone treats a path as past the "cannot be fixed in TypeScript" line.

## 6. Run it on a phone and on a desktop

Use Chrome. The page is `/spike` on a build that sends COOP and COEP (the preview server and `app/vercel.json` do). Leave the tab in the foreground. A software-WebGL flag in the JSON (`softwareRenderer: true`) means the number is not the device GPU.

Phone, inner screen (the browser window under 1000 px wide, on the phone, not a desktop emulator):

1. Open `/spike`.
2. Tap **Run gesture ledger**. Wait until the status says Done. It visits 10k, 50k, 100k, and 500k, three gestures each. 500k can take a while.
3. Tap **Copy JSON** (or **Copy CSV**) and keep that text.
4. If you want the long sample, tap **Run 5-minute sustain** and leave the phone awake and the tab visible for five minutes. Copy the ledger again. The sustained row is the 100k orbit.
5. Read 50k and 100k p95. The inner-screen guess is 30 fps at 50k (about 33 ms). The desktop line is 16.7 ms p95 at 100k.

Desktop:

1. Open `/spike` in a normal Chrome window (the buffer matches that window).
2. Click **Run gesture ledger**. Wait until Done.
3. Click **Copy JSON**.
4. Optional: **Run 5-minute sustain**, then copy again.
5. Compare 100k orbit, pan, and zoom p95 to 16.7 ms. If `softwareRenderer` is true, the GPU was software and the comparison does not count.

From a checkout, the same full gesture ledger is `npm run perf:ledger` in `app/`. That run is headless and is the VM table above when the browser is software WebGL.

## Sources

- Spike probe: `app/packages/app/src/spike/wasmProbe.ts`, `WasmFeatureCard.tsx`
- Ledger: `app/packages/app/src/spike/frameLedger.ts`, `frameHarness.ts`, `FrameLedgerCard.tsx`
- Header check: `app/e2e/journeys/isolation-headers.spec.ts`
- Headers: `app/vercel.json`, `app/vite.config.ts` (`server` and `preview`)
- Precache: `app/vite.config.ts` (`VitePWA` workbox; `spike.html` is ignored)
- Hot paths: `app/e2e/perf/hotPath.perf.test.ts`
