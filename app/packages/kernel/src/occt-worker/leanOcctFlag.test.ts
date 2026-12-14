import { describe, expect, it } from 'vitest';
import { isLeanOcctWorker, resolveLeanOcct } from './leanOcctFlag';

describe('lean OCCT flag', () => {
  it('stays off unless the query or the stored value asks for it', () => {
    expect(resolveLeanOcct({ search: '', stored: null })).toBe(false);
    expect(resolveLeanOcct({ search: '?other=1', stored: null })).toBe(false);
    expect(resolveLeanOcct({ search: '', stored: '0' })).toBe(false);
    expect(resolveLeanOcct({ search: '?leanOcct=1', stored: null })).toBe(true);
    expect(resolveLeanOcct({ search: '', stored: '1' })).toBe(true);
    expect(resolveLeanOcct({ search: '?leanOcct=0', stored: '1' })).toBe(false);
  });

  it('recognises only the lean worker name', () => {
    expect(isLeanOcctWorker('lean-occt')).toBe(true);
    expect(isLeanOcctWorker('occt')).toBe(false);
    expect(isLeanOcctWorker('')).toBe(false);
  });
});
