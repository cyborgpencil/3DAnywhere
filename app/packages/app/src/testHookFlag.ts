export const LIVE_TEST_FLAG_PARAM = '3da-test';
export const LIVE_TEST_FLAG_VALUE = '1';

/** True when `?3da-test=1` is present in the URL query string. */
export function hasLiveTestUrlFlag(search?: string): boolean {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (!query) {
    return false;
  }
  return new URLSearchParams(query).get(LIVE_TEST_FLAG_PARAM) === LIVE_TEST_FLAG_VALUE;
}

/** True in dev, `--mode test`, or when the read-only live URL test flag (`?3da-test=1`) is set. */
export function shouldEnableTestHarness(search?: string): boolean {
  return import.meta.env.DEV || import.meta.env.MODE === 'test' || hasLiveTestUrlFlag(search);
}
