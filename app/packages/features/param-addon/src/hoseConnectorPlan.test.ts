import { describe, expect, it } from 'vitest';
import { HOSE_CONNECTOR_DEFINITION, buildParametricPlan } from './index';

describe('hoseConnectorPlan', () => {
  it('builds couplers, round-to-square transitions, funnels, elbows, tees, and Y splitters', () => {
    for (const preset of HOSE_CONNECTOR_DEFINITION.presets ?? []) {
      const res = buildParametricPlan(HOSE_CONNECTOR_DEFINITION, preset.values, {
        componentId: 'comp-1',
      });
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
      expect(res.input?.features.some((f) => f.op === 'cut')).toBe(true);
    }

    const elbow45 = buildParametricPlan(
      HOSE_CONNECTOR_DEFINITION,
      {
        connectorType: 'elbow-45',
        endAShape: 'round',
        endBShape: 'rectangle',
        endBSize: 50,
        endBHeight: 34,
        threadedEnd: 'both',
        flange: true,
      },
      { componentId: 'comp-1' },
    );
    expect(elbow45.valid).toBe(true);
    expect(elbow45.input?.features.some((f) => f.name === 'Mount Flange')).toBe(true);
    expect(elbow45.input?.features.some((f) => f.name.startsWith('End A Thread'))).toBe(true);
  });

  it('rejects wall thicknesses leaving less than 3 mm bore', () => {
    const bad = buildParametricPlan(
      HOSE_CONNECTOR_DEFINITION,
      { sizeMode: 'outer', endBSize: 8, wallThickness: 3 },
      { componentId: 'comp-1' },
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors[0]).toContain('End B inner passage');
  });
});
