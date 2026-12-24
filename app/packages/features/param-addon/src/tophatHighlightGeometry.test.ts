import { describe, expect, it } from 'vitest';
import {
  TOPHAT_REGION_LABEL,
  buildTophatHighlight,
  flangeOutlineRadius,
  tophatRegionForField,
  type TophatRegion,
} from './tophatHighlightGeometry';
import { TOPHAT_BRACKET_DEFINITION, TOPHAT_DEFAULT_VALUES } from './tophatBracketDefinition';

const REGIONS: readonly TophatRegion[] = ['flange', 'bottomHoles', 'hub', 'sideHoles', 'bore'];

describe('Tophat Bracket active-field highlight geometry (Q-331)', () => {
  it('maps every definition field to exactly one plain-language region', () => {
    const regions = new Set<TophatRegion>();
    for (const f of TOPHAT_BRACKET_DEFINITION.fields) {
      const region = tophatRegionForField(f.key);
      expect(region, f.key).not.toBeNull();
      if (region) regions.add(region);
    }
    expect([...regions].sort()).toEqual([...REGIONS].sort());
    expect(tophatRegionForField(null)).toBeNull();
    expect(tophatRegionForField('unknownKey')).toBeNull();
  });

  it('routes representative keys to the region the user is editing', () => {
    expect(tophatRegionForField('bottomDiameter')).toBe('flange');
    expect(tophatRegionForField('bottomHoleDia')).toBe('bottomHoles');
    expect(tophatRegionForField('bottomBoltCircle')).toBe('bottomHoles');
    expect(tophatRegionForField('topHeight')).toBe('hub');
    expect(tophatRegionForField('topSideHoleHeight')).toBe('sideHoles');
    expect(tophatRegionForField('boreNptSize')).toBe('bore');
  });

  it('uses the simplified section names for the region labels', () => {
    expect(Object.values(TOPHAT_REGION_LABEL)).toEqual([
      'Bottom',
      'Bottom holes',
      'Top',
      'Side holes',
      'Inside bore',
    ]);
    const sections = new Set(TOPHAT_BRACKET_DEFINITION.fields.map((f) => f.section));
    expect([...sections]).toEqual(['Bottom', 'Bottom holes', 'Top', 'Side holes', 'Inside bore']);
  });

  it.each(REGIONS)('builds non-empty finite polygons inside the part for %s', (region) => {
    const hl = buildTophatHighlight(TOPHAT_DEFAULT_VALUES, region);
    expect(hl.region).toBe(region);
    expect(hl.polygons.length).toBeGreaterThan(0);
    for (const poly of hl.polygons) {
      expect(poly.length).toBeGreaterThanOrEqual(3);
      for (const p of poly) {
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(114.3 / 2 + 1);
        expect(p.z).toBeGreaterThanOrEqual(-0.001);
        expect(p.z).toBeLessThanOrEqual(12 + 18 + 0.001);
      }
    }
    expect(Number.isFinite(hl.anchor.x + hl.anchor.y + hl.anchor.z)).toBe(true);
  });

  it('draws one hole group per requested bottom and side hole', () => {
    const none = buildTophatHighlight(
      { ...TOPHAT_DEFAULT_VALUES, bottomHoleType: 'none', topSideHoleType: 'none' },
      'bottomHoles',
    );
    expect(none.polygons).toHaveLength(0);
    const three = buildTophatHighlight(
      { ...TOPHAT_DEFAULT_VALUES, bottomHoleCount: 3 },
      'bottomHoles',
    );
    const four = buildTophatHighlight(
      { ...TOPHAT_DEFAULT_VALUES, bottomHoleCount: 4 },
      'bottomHoles',
    );
    expect(four.polygons.length / three.polygons.length).toBeCloseTo(4 / 3, 5);
    const sideOff = buildTophatHighlight(
      { ...TOPHAT_DEFAULT_VALUES, topSideHoleType: 'none' },
      'sideHoles',
    );
    expect(sideOff.polygons).toHaveLength(0);
    expect(sideOff.anchor.z).toBeGreaterThan(12);
  });

  it('follows the flange outline for round, square and rounded-square bottoms', () => {
    expect(flangeOutlineRadius(0.3, 50, 50)).toBeCloseTo(50, 2);
    expect(flangeOutlineRadius(0, 50, 0)).toBeCloseTo(50, 2);
    expect(flangeOutlineRadius(Math.PI / 4, 50, 0)).toBeCloseTo(50 * Math.SQRT2, 2);
    const rounded = flangeOutlineRadius(Math.PI / 4, 50, 10);
    expect(rounded).toBeLessThan(50 * Math.SQRT2);
    expect(rounded).toBeGreaterThan(50);
    const sq = buildTophatHighlight({ ...TOPHAT_DEFAULT_VALUES, bottomShape: 'square' }, 'flange');
    const corner = Math.max(...sq.polygons.flat().map((p) => Math.hypot(p.x, p.y)));
    expect(corner).toBeGreaterThan(114.3 / 2 + 10);
  });
});
