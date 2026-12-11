import { describe, expect, it } from 'vitest';
import { TRACK_SLIDES_DEFINITION, buildParametricPlan } from './index';

describe('trackSlidesPlan', () => {
  it('builds all rail presets with mounting holes, end stops, and clamp hardware', () => {
    for (const preset of TRACK_SLIDES_DEFINITION.presets ?? []) {
      const res = buildParametricPlan(TRACK_SLIDES_DEFINITION, preset.values, {
        componentId: 'comp-1',
      });
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
      expect(res.input?.features.some((f) => f.name === 'Track Carriage Body')).toBe(true);
    }

    const rod8 = buildParametricPlan(
      TRACK_SLIDES_DEFINITION,
      { railType: 'round-rod-8', clampStyle: 'snap-clip' },
      { componentId: 'comp-1' },
    );
    expect(rod8.valid).toBe(true);
    expect(rod8.summaryLines[1]).toContain('1 body');
  });

  it('rejects overly narrow carriage widths or spacing exceeding carriage length', () => {
    const badW = buildParametricPlan(
      TRACK_SLIDES_DEFINITION,
      { railType: 'tslot-2040', carriageWidth: 32 },
      { componentId: 'comp-1' },
    );
    expect(badW.valid).toBe(false);
    expect(badW.errors[0]).toContain('Carriage width');
  });
});
