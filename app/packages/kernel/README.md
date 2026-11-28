# packages\kernel

The `Kernel` interface (`api\`), structured-clone-safe worker protocol and 3-lane request queue (`protocol\`), rebuild helpers (`rebuild\`), instant deterministic `FakeKernel` for tool and UI tests (`fake\`), and the OpenCascade 8 WASM worker (`occt-worker\`).

- **Public entry:** `src\index.ts` (all consumers import `@3da/kernel` only).
- **Subfolders:** `api\`, `rebuild\`, `protocol\`, `fake\`, `occt-worker\`.

_Implemented at step 0: `Kernel` interface, `KernelError`, `defaultVolumeSanityCheck`, structured-clone-safe protocol types, 3-lane request queue (`commit` FIFO priority, `preview` latest-wins, `job` FIFO, cancel & `AbortSignal`), rebuild helpers (`filterActiveFeatures`, `hashFeatureInput`, `createKeepLastGoodState`), and `FakeKernel` with Vitest suites. `occt-worker\` remains a placeholder until the Phase 0 spike. See `ARCHITECTURE.md` in the project / repo root._
