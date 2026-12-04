import { describe, expect, it } from 'vitest';
import { describeKernelStartError } from './kernelErrorText';

describe('describeKernelStartError', () => {
  it('turns a worker timeout into plain words', () => {
    expect(describeKernelStartError(new Error('OCCT worker timed out after 120000 ms'))).toBe(
      '3D engine is taking too long to start',
    );
  });
  it('falls back to a generic message without internals', () => {
    expect(describeKernelStartError(new Error('wasm fetch failed: 503'))).toBe(
      "3D engine couldn't start",
    );
    expect(describeKernelStartError({})).toBe("3D engine couldn't start");
  });
});
