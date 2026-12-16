import { describe, expect, it } from 'vitest';
import { BEARING_DEFINITION, applyBearingModeDefaults } from './bearingDefinition';
import {
  BEARING_608_DEFAULTS,
  computeBearingGeometry,
  readBearingDims,
  validateBearingDims,
} from './bearingDims';
import { buildParametricPlan } from './buildParametricPlan';
import { resolveDefinitionValues } from './builtinDefinitions';

describe('Parametric 608 Bearing plan & clearances', () => {
  it('matches real 608 geometry (8 x 22 x 7 mm, 7 x 3.969 mm balls, 14.7 pitch, 11.8/17.6 shoulders)', () => {
    const vals = resolveDefinitionValues(BEARING_DEFINITION);
    const dims = readBearingDims(vals);
    expect(dims.bore).toBe(8);
    expect(dims.outerDia).toBe(22);
    expect(dims.width).toBe(7);
    expect(dims.ballCount).toBe(7);
    expect(dims.ballDia).toBe(3.969);
    expect(dims.pitchDia).toBe(14.7);
    expect(dims.innerShoulderDia).toBe(11.8);
    expect(dims.outerShoulderDia).toBe(17.6);
    expect(dims.edgeChamfer).toBe(0.3);
    expect(dims.easeGap).toBe(0.25);
    expect(dims.mode).toBe('print-in-place');
    expect(dims.shields).toBe(false);
    expect(dims.cage).toBe(false);
    expect(validateBearingDims(dims)).toEqual([]);

    const geo = computeBearingGeometry(dims);
    expect(geo.rGroove).toBeCloseTo(BEARING_608_DEFAULTS.grooveConformity * 3.969, 2);
    expect(geo.rBallEff).toBeCloseTo(3.969 / 2 - 0.25, 3);
    // Radial opening between shoulders (8.8 - 5.9 = 2.90 mm) is smaller than effective ball diameter (3.469 mm), keeping balls trapped.
    expect(geo.rBallEff * 2).toBeGreaterThan(geo.rOuterSh - geo.rInnerSh);
  });

  it('keeps balls trapped and free of adjacent-ball overlap across full ease slider (0.15..0.40 mm)', () => {
    for (const easeGap of [0.15, 0.2, 0.25, 0.3, 0.4]) {
      const vals = resolveDefinitionValues(BEARING_DEFINITION, { easeGap });
      const dims = readBearingDims(vals);
      expect(validateBearingDims(dims)).toEqual([]);
      const res = buildParametricPlan(BEARING_DEFINITION, vals, { componentId: 'c1' });
      expect(res.valid).toBe(true);
      expect(res.input?.features.some((f) => f.kind === 'revolve')).toBe(true);
      expect(res.input?.features.some((f) => f.kind === 'circular-pattern')).toBe(true);
    }
  });

  it('defaults ZZ shields ON in replica mode and OFF in print-in-place mode', () => {
    const base = resolveDefinitionValues(BEARING_DEFINITION);
    const replica = applyBearingModeDefaults(base, 'replica');
    expect(replica.mode).toBe('replica');
    expect(replica.shields).toBe(true);

    const pip = applyBearingModeDefaults(replica, 'print-in-place');
    expect(pip.mode).toBe('print-in-place');
    expect(pip.shields).toBe(false);

    const repDims = readBearingDims(replica);
    expect(computeBearingGeometry(repDims).rBallEff).toBeCloseTo(3.969 / 2, 3);
  });

  it('emits optional shields, crowned cage, and rim ease engraving cleanly', () => {
    const baseRes = buildParametricPlan(BEARING_DEFINITION, {}, { componentId: 'c1' });
    expect(baseRes.valid).toBe(true);
    expect(baseRes.summaryLines.join(' ')).toContain('9');

    const fullVals = resolveDefinitionValues(BEARING_DEFINITION, {
      shields: true,
      cage: true,
      engraveGap: true,
    });
    const fullRes = buildParametricPlan(BEARING_DEFINITION, fullVals, { componentId: 'c1' });
    expect(fullRes.valid).toBe(true);
    expect(fullRes.summaryLines.join(' ')).toContain('12');
    expect(fullRes.input?.features.some((f) => f.name === 'Bottom ZZ Shield')).toBe(true);
    expect(fullRes.input?.features.some((f) => f.name === 'Top ZZ Shield')).toBe(true);
    expect(fullRes.input?.features.some((f) => f.name === 'Cage Retainer Posts')).toBe(true);
    expect(fullRes.input?.features.some((f) => f.name === 'Engrave Ease Gap')).toBe(true);
  });

  it('rejects impossible bearing dimensions with validation errors', () => {
    const bad = buildParametricPlan(
      BEARING_DEFINITION,
      { bore: 15, outerDia: 20, ballCount: 16, ballDia: 4 },
      { componentId: 'c1' },
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});
