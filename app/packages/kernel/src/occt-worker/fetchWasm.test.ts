import { describe, expect, it, vi } from 'vitest';
import { fetchWasmBytes } from './fetchWasm';

const okResponse = (bytes: number): Response =>
  ({
    ok: true,
    status: 200,
    url: 'x.wasm',
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(bytes)),
  }) as Response;
const statusResponse = (status: number): Response =>
  ({
    ok: false,
    status,
    url: 'x.wasm',
    arrayBuffer: () => Promise.reject(new Error('no body')),
  }) as Response;
const sleep = vi.fn(() => Promise.resolve());

describe('fetchWasmBytes', () => {
  it('retries once after a network-level failure (for example a cache write failure)', async () => {
    const fetchFn = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okResponse(8));
    const bytes = await fetchWasmBytes('x.wasm', { fetchFn, sleep });
    expect(bytes.byteLength).toBe(8);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn).toHaveBeenCalledWith('x.wasm', { credentials: 'same-origin' });
  });

  it('retries when reading the body fails and after a 5xx', async () => {
    const brokenBody = {
      ok: true,
      status: 200,
      url: 'x.wasm',
      arrayBuffer: () => Promise.reject(new TypeError('network error')),
    } as Response;
    const fetchFn = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(brokenBody)
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(okResponse(4));
    const bytes = await fetchWasmBytes('x.wasm', { fetchFn, sleep, attempts: 3 });
    expect(bytes.byteLength).toBe(4);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 4xx and gives up after the last attempt', async () => {
    const notFound = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValue(statusResponse(404));
    await expect(fetchWasmBytes('x.wasm', { fetchFn: notFound, sleep })).rejects.toThrow('(404)');
    expect(notFound).toHaveBeenCalledTimes(1);

    const offline = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchWasmBytes('x.wasm', { fetchFn: offline, sleep })).rejects.toThrow(
      'Failed to fetch',
    );
    expect(offline).toHaveBeenCalledTimes(2);
  });
});
