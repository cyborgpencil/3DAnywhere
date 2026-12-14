// Lean OCCT is off unless the page asks for it. The stock replicad build stays the default.

export const LEAN_OCCT_QUERY = 'leanOcct';
export const LEAN_OCCT_STORAGE_KEY = '3da.leanOcct';
export const LEAN_OCCT_WORKER_NAME = 'lean-occt';
export const STOCK_OCCT_WORKER_NAME = 'occt';

/** `?leanOcct=1` turns it on. `?leanOcct=0` turns it off. Otherwise the stored value `1` turns it on. */
export function resolveLeanOcct(input: {
  readonly search: string;
  readonly stored: string | null;
}): boolean {
  const query = new URLSearchParams(input.search).get(LEAN_OCCT_QUERY);
  if (query === '0') return false;
  if (query === '1') return true;
  return input.stored === '1';
}

export function isLeanOcctWorker(name: string): boolean {
  return name === LEAN_OCCT_WORKER_NAME;
}

export function leanOcctEnabledInPage(): boolean {
  if (typeof window === 'undefined') return false;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LEAN_OCCT_STORAGE_KEY);
  } catch {
    // Storage can be blocked. The flag stays off.
  }
  return resolveLeanOcct({ search: window.location.search, stored });
}
