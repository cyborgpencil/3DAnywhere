import { describe, expect, it } from 'vitest';
import { computeFloorHeight } from './floorHeight';

describe('computeFloorHeight', () => {
  it('computes orthographic height ratio when bases share the same floor Y', () => {
    const res = computeFloorHeight({
      refBase: { x: 100, y: 500 },
      refTop: { x: 100, y: 400 },
      refHeightMm: 100,
      targetBase: { x: 300, y: 500 },
      targetTop: { x: 300, y: 300 },
      horizonY: 200,
    });
    expect(res).not.toBeNull();
    expect(res?.heightMm).toBeCloseTo(200, 4);
    expect(res?.depthRatio).toBeCloseTo(1, 5);
    expect(res?.usedPerspective).toBe(true);
  });

  it('applies perspective depth ratio when target stands further from camera than reference', () => {
    // horizon at y=100; refBase at y=500 (dy=400), targetBase at y=300 (dy=200) -> 2x farther
    // Equal 200 mm height in 3D projects to half pixel height (50 px vs 100 px) at 2x depth.
    const res = computeFloorHeight({
      refBase: { x: 100, y: 500 },
      refTop: { x: 100, y: 400 },
      refHeightMm: 200,
      targetBase: { x: 300, y: 300 },
      targetTop: { x: 300, y: 250 },
      horizonY: 100,
    });
    expect(res).not.toBeNull();
    expect(res?.depthRatio).toBeCloseTo(2, 4);
    expect(res?.heightMm).toBeCloseTo(200, 4);
  });

  it('falls back to pure pixel ratio when horizonY is omitted', () => {
    const res = computeFloorHeight({
      refBase: { x: 100, y: 500 },
      refTop: { x: 100, y: 400 },
      refHeightMm: 50,
      targetBase: { x: 200, y: 420 },
      targetTop: { x: 200, y: 220 },
    });
    expect(res?.usedPerspective).toBe(false);
    expect(res?.heightMm).toBeCloseTo(100, 4);
  });

  it('returns null for degenerate segments or invalid reference height', () => {
    expect(
      computeFloorHeight({
        refBase: { x: 10, y: 10 },
        refTop: { x: 10, y: 10 },
        refHeightMm: 100,
        targetBase: { x: 20, y: 20 },
        targetTop: { x: 20, y: 40 },
      }),
    ).toBeNull();
    expect(
      computeFloorHeight({
        refBase: { x: 10, y: 10 },
        refTop: { x: 10, y: 50 },
        refHeightMm: 0,
        targetBase: { x: 20, y: 20 },
        targetTop: { x: 20, y: 40 },
      }),
    ).toBeNull();
  });
});
