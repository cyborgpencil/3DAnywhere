# Wasm Phase 0 — measure and prep

Recorded 2026-12-13 on branch `grok/wasm-phase0`. This note covers the capability probe and the cross-origin isolation check only.

The frame-time harness, hot-path ranking, phone and desktop speed-run instructions, and the gate note were deferred. They are not in this note.

## Time

Wall clock on this pass, UTC:

| Step | What | Time |
| --- | --- | --- |
| Read | Spike page, service worker, `vercel.json`, perf harness (left unchanged) | 22:50–22:56 |
| 1 | Wasm feature probe on `/spike`, unit tests, commit | 22:56–22:59 (about 3 min) |
| 2 | COOP/COEP check. The browser run itself finished in 9 s; the header test was 2.4 s | 22:59 |
| 5 | This note | 22:59 |

Steps 1 and 2 were written in the same short window. The browser confirmation of both is the step 2 run.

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

## Sources

- Spike probe: `app/packages/app/src/spike/wasmProbe.ts`, `WasmFeatureCard.tsx`
- Header check: `app/e2e/journeys/isolation-headers.spec.ts`
- Headers: `app/vercel.json`, `app/vite.config.ts` (`server` and `preview`)
- Precache: `app/vite.config.ts` (`VitePWA` workbox; `spike.html` is ignored)
