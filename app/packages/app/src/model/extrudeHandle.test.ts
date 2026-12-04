import { describe, expect, it } from 'vitest';
import { depthFromReach, handleReachMm, handleTipMm } from './extrudeHandle';

const axis = { baseMm: { x: 1, y: 2, z: 3 }, dir: { x: 0, y: 0, z: 1 } };

describe('extrude depth handle math', () => {
  it('puts the grip one depth along the axis, half of it for symmetric', () => {
    expect(handleTipMm(axis, 20, 'positive')).toEqual({ x: 1, y: 2, z: 23 });
    expect(handleReachMm(20, 'symmetric')).toBe(10);
  });

  it('snaps dragged depths to 0.1 mm and never goes below 0.1 mm', () => {
    expect(depthFromReach(12.34, 'positive')).toBe(12.3);
    expect(depthFromReach(-5, 'positive')).toBe(0.1);
    expect(depthFromReach(6.02, 'symmetric')).toBe(12);
  });
});
