import { describe, expect, it } from 'vitest';

describe('core toolchain smoke test', () => {
  it('runs Vitest in Node', () => {
    expect(1 + 1).toBe(2);
  });
});
