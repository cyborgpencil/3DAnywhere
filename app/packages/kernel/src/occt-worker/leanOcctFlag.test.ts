import { describe, expect, it } from 'vitest';
import { isLeanOcctWorker, resolveLeanOcct } from './leanOcctFlag';

describe('lean OCCT flag', () => {
  it('stays off unless the query is exactly 1', () => {
    expect(resolveLeanOcct('')).toBe(false);
    expect(resolveLeanOcct('?other=1')).toBe(false);
    expect(resolveLeanOcct('?leanOcct=0')).toBe(false);
    expect(resolveLeanOcct('?leanOcct=1')).toBe(true);
    expect(resolveLeanOcct('?foo=1&leanOcct=1')).toBe(true);
  });

  it('recognises only the lean worker name', () => {
    expect(isLeanOcctWorker('lean-occt')).toBe(true);
    expect(isLeanOcctWorker('occt')).toBe(false);
    expect(isLeanOcctWorker('')).toBe(false);
  });
});
