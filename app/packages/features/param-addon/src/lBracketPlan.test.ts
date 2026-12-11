import { describe, expect, it } from 'vitest';
import { L_BRACKET_DEFINITION, buildParametricPlan } from './index';

describe('lBracketPlan', () => {
  it('builds the 4x4 in default L-bracket with gusset and 4 mounting holes', () => {
    const res = buildParametricPlan(L_BRACKET_DEFINITION, {}, { componentId: 'comp-1' });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.summaryLines[0]).toContain('101.6 × 101.6 × 50.8 mm');
    expect(res.summaryLines[1]).toContain('4 mounting hole(s)');
    expect(res.input?.features.some((f) => f.name === 'Corner Gusset')).toBe(true);
  });

  it('builds optional mounting disc in bridge and boolean modes with bridge before disc', () => {
    const bridged = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { mountingDisc: true, discJoinMode: 'bridge' },
      { componentId: 'comp-1' },
    );
    expect(bridged.valid).toBe(true);
    const names = bridged.input?.features.map((f) => f.name) ?? [];
    expect(names.indexOf('Disc Bridge')).toBeGreaterThan(-1);
    expect(names.indexOf('Disc Bridge')).toBeLessThan(names.indexOf('Mounting Disc'));

    const fused = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { mountingDisc: true, discJoinMode: 'boolean' },
      { componentId: 'comp-1' },
    );
    expect(fused.valid).toBe(true);
    expect(fused.input?.features.some((f) => f.name === 'Disc Bridge')).toBe(false);
    expect(fused.input?.features.some((f) => f.name === 'Mounting Disc')).toBe(true);
  });

  it('rejects impossible hole or gusset dimensions with plain errors', () => {
    const bad = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legA: 40, legAHoles: 4, holeSpacing: 30 },
      { componentId: 'comp-1' },
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors[0]).toContain('Leg A holes');
  });
});
