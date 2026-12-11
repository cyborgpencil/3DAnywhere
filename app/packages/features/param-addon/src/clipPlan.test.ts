import { describe, expect, it } from 'vitest';
import { CLIP_DEFINITION, buildParametricPlan } from './index';

describe('clipPlan', () => {
  it('builds flat box clips and contoured Rugged Box clip/draw profiles', () => {
    for (const preset of CLIP_DEFINITION.presets ?? []) {
      const res = buildParametricPlan(CLIP_DEFINITION, preset.values, {
        componentId: 'comp-1',
      });
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
      expect(res.input?.features.some((f) => f.name === 'Clip Body')).toBe(true);
    }
  });

  it('rejects clip lengths shorter than 3x thickness or oversized mount bores', () => {
    const bad = buildParametricPlan(
      CLIP_DEFINITION,
      { length: 16, thickness: 8 },
      { componentId: 'comp-1' },
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors[0]).toContain('Clip length');
  });
});
