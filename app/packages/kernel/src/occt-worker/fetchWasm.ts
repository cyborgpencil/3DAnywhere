export type FetchWasmOptions = {
  readonly attempts?: number;
  readonly retryDelayMs?: number;
  readonly fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
  readonly sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Downloads the OCCT WASM bytes, retrying a network-level failure or a 5xx once by default.
 * A first visit can race the service worker precaching the same 23 MB file (a browser cache
 * write failure shows up as a failed fetch); a second try then succeeds from the cache or network.
 */
export async function fetchWasmBytes(
  url: string,
  options: FetchWasmOptions = {},
): Promise<ArrayBuffer> {
  const attempts = Math.max(1, options.attempts ?? 2);
  const fetchFn = options.fetchFn ?? ((u: string, init: RequestInit) => fetch(u, init));
  const sleep = options.sleep ?? defaultSleep;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchFn(url, { credentials: 'same-origin' });
      if (!response.ok) {
        const error = new Error(
          `Failed to fetch OCCT WASM (${String(response.status)}): ${response.url}`,
        );
        if (response.status < 500) throw Object.assign(error, { retryable: false });
        throw error;
      }
      return await response.arrayBuffer();
    } catch (error) {
      lastError = error;
      const retryable = !(
        error instanceof Error &&
        'retryable' in error &&
        error.retryable === false
      );
      if (!retryable || attempt === attempts) break;
      await sleep(options.retryDelayMs ?? 500);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch OCCT WASM');
}
