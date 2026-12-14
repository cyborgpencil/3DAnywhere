// Lean OCCT is off unless the page asks for it. The stock replicad build stays the default.

export const LEAN_OCCT_QUERY = 'leanOcct';
export const LEAN_OCCT_WORKER_NAME = 'lean-occt';
export const STOCK_OCCT_WORKER_NAME = 'occt';

/** Only `?leanOcct=1` turns the lean build on. Anything else, including no query, stays on the stock kernel. */
export function resolveLeanOcct(search: string): boolean {
  return new URLSearchParams(search).get(LEAN_OCCT_QUERY) === '1';
}

export function isLeanOcctWorker(name: string): boolean {
  return name === LEAN_OCCT_WORKER_NAME;
}

export function leanOcctEnabledInPage(): boolean {
  if (typeof window === 'undefined') return false;
  return resolveLeanOcct(window.location.search);
}
