import { describe, expect, it } from 'vitest';
import { CLAMPS_DEFINITION, buildParametricPlan } from './index';

describe('clampsPlan', () => {
  it('builds all 6 parametric clamp variants with shared Nuts & Bolts hardware', () => {
    for (const preset of CLAMPS_DEFINITION.presets ?? []) {
      const res = buildParametricPlan(CLAMPS_DEFINITION, preset.values, {
        componentId: 'comp-1',
      });
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
      expect(res.input?.features.length).toBeGreaterThanOrEqual(1);
    }

    const cClamp = buildParametricPlan(
      CLAMPS_DEFINITION,
      { clampType: 'c-clamp', screwSystem: 'sae', saeScrewSize: '1/4' },
      { componentId: 'comp-1' },
    );
    expect(cClamp.valid).toBe(true);
    expect(cClamp.summaryLines[1]).toContain('1/4');
    expect(cClamp.input?.features.some((f) => f.name === 'Clamp Nut')).toBe(true);
  });

  it('rejects jaw widths too narrow for selected hardware diameter', () => {
    const bad = buildParametricPlan(
      CLAMPS_DEFINITION,
      { clampType: 'c-clamp', jawWidth: 10, metricScrewSize: 'M12' },
      { componentId: 'comp-1' },
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors[0]).toContain('Jaw width');
  });
});
