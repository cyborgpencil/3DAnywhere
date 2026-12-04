import { describe, expect, it } from 'vitest';
import { filtersForMode } from './selectionFilters';

describe('filtersForMode', () => {
  it('picks exactly one element kind per selection-bar mode', () => {
    expect(filtersForMode('body')).toEqual({
      body: true,
      face: false,
      edge: false,
      vertex: false,
      xray: false,
    });
    expect(filtersForMode('vertex')).toMatchObject({ body: false, vertex: true });
    expect(filtersForMode('edge')).toMatchObject({ body: false, edge: true, vertex: false });
    expect(filtersForMode('face')).toMatchObject({ body: false, face: true, edge: false });
  });

  it('carries X-ray through to picking', () => {
    expect(filtersForMode('vertex', true).xray).toBe(true);
  });
});
