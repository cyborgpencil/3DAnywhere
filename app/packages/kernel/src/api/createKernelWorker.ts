/** The app kernel worker using the single stock OCCT WASM build. */
export function createKernelWorker(): Worker {
  return new Worker(new URL('../occt-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'occt',
  });
}
