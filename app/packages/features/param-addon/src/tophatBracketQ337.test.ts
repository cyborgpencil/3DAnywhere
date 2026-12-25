import { describe, expect, it } from 'vitest';
import {
  TOPHAT_BRACKET_DEFINITION,
  buildParametricPlan,
  computeTophatGeometry,
  readTophatDims,
  validateTophatDims,
} from './index';

/** Updated 50 mm round flange, 26 mm x 15 mm hub, 16.45 mm open smooth bore, 4 mm holes. */
const BASE = {
  bottomShape: 'round',
  bottomDiameter: 50,
  bottomThickness: 5,
  bottomEdgeFillet: 0.5,
  bottomHoleCount: 4,
  bottomHoleDia: 4,
  bottomBoltCircle: 39,
  bottomHoleStartAngle: 45,
  topOuterDiameter: 26,
  topHeight: 15,
  topTaper: 0,
  topNeckFillet: 1.5,
  topSideHoleCount: 2,
  topSideHoleDia: 4,
  topSideHoleHeight: 7.5,
  topSideHoleStartAngle: 0,
  boreMode: 'smooth',
  boreThrough: 'open',
  boreDiameter: 16.45,
} as const;

const COUNTERBORE = {
  ...BASE,
  bottomHoleType: 'counterbore',
  bottomCboreDia: 7,
  bottomCboreDepth: 3,
  topSideHoleType: 'counterbore',
  topSideCboreDia: 7,
  topSideCboreDepth: 3,
} as const;

function plan(values: Record<string, number | string | boolean>) {
  return buildParametricPlan(TOPHAT_BRACKET_DEFINITION, values, { componentId: 'comp-1' });
}

describe('Tophat Bracket 50 x 15 x 4 mm recessed-hole configuration', () => {
  it('builds with 0 errors and 0 warnings using counterbores (7 mm dia x 3 mm deep)', () => {
    const res = plan(COUNTERBORE);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.valid).toBe(true);
    const g = computeTophatGeometry(readTophatDims(COUNTERBORE));
    expect(g.zTotal).toBe(20);
    expect(g.boltRadius).toBeCloseTo(19.5, 3);
    expect(g.bore.zBottom).toBe(0);
    expect(g.bore.rBottom).toBeCloseTo(8.225, 3);
    expect(g.bore.rTop).toBeCloseTo(8.225, 3);
    expect(g.zHoleHeight).toBe(7.5);
  });

  it('keeps the bolt circle exactly where requested (no auto-move) and clear of the hub', () => {
    const g = computeTophatGeometry(readTophatDims(COUNTERBORE));
    const headR = 3.5;
    expect(g.boltRadius).toBeCloseTo(19.5, 3);
    expect(g.boltRadius - headR).toBeGreaterThan(g.rHubBase + g.neckFillet);
    expect(g.boltRadius + headR).toBeLessThan(g.rFlange - g.edgeFillet);
  });

  it('a countersink cannot give 3 mm depth at 7 mm head: 90 degree cone is only 1.5 mm deep', () => {
    const csk = { ...BASE, bottomHoleType: 'countersunk', bottomCskDia: 7, topSideHoleType: 'through' };
    const res = plan(csk);
    expect(res.valid).toBe(true);
    expect(res.warnings).toEqual([]);
    const d = readTophatDims(csk);
    expect((d.bottomCskDia - d.bottomHoleDia) / 2).toBeCloseTo(1.5, 6);
    const hasDepthField = TOPHAT_BRACKET_DEFINITION.fields.some((f) => /Csk.*Depth/i.test(f.key));
    expect(hasDepthField).toBe(false);
  });

  it('the counterbore leaves 2 mm of flange under the recess and 1.775 mm of hub wall', () => {
    const d = readTophatDims(COUNTERBORE);
    expect(d.bottomThickness - d.bottomCboreDepth).toBe(2);
    expect(validateTophatDims(d)).toEqual([]);
    const wall = d.topOuterDiameter / 2 - d.boreDiameter / 2;
    expect(wall - d.topSideCboreDepth).toBeCloseTo(1.775, 3);
  });
});
