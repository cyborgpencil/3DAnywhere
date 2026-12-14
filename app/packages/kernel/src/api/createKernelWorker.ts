import {
  leanOcctEnabledInPage,
  LEAN_OCCT_WORKER_NAME,
  STOCK_OCCT_WORKER_NAME,
} from '../occt-worker/leanOcctFlag';

/** The app kernel worker. The name selects the stock OCCT build or the lean one. Default is stock. */
export function createKernelWorker(): Worker {
  return new Worker(new URL('../occt-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: leanOcctEnabledInPage() ? LEAN_OCCT_WORKER_NAME : STOCK_OCCT_WORKER_NAME,
  });
}
