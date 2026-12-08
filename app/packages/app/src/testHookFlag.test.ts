import { describe, expect, it, vi } from 'vitest';
import { hasLiveTestUrlFlag } from './testHookFlag';

describe('hasLiveTestUrlFlag', () => {
  it('returns true only when ?3da-test=1 is present', () => {
    expect(hasLiveTestUrlFlag('')).toBe(false);
    expect(hasLiveTestUrlFlag('?')).toBe(false);
    expect(hasLiveTestUrlFlag('?foo=1')).toBe(false);
    expect(hasLiveTestUrlFlag('?3da-test=0')).toBe(false);
    expect(hasLiveTestUrlFlag('?3da-test=true')).toBe(false);
    expect(hasLiveTestUrlFlag('?3da-test=1')).toBe(true);
    expect(hasLiveTestUrlFlag('?a=b&3da-test=1&c=d')).toBe(true);
  });

  it('never reads or writes browser storage', () => {
    const lsGet = vi.spyOn(Storage.prototype, 'getItem');
    const lsSet = vi.spyOn(Storage.prototype, 'setItem');
    try {
      expect(hasLiveTestUrlFlag('?3da-test=1')).toBe(true);
      expect(hasLiveTestUrlFlag('')).toBe(false);
      expect(lsGet).not.toHaveBeenCalled();
      expect(lsSet).not.toHaveBeenCalled();
    } finally {
      lsGet.mockRestore();
      lsSet.mockRestore();
    }
  });
});
