import { describe, expect, it } from 'vitest';
import {
  L_BRACKET_DEFINITION,
  buildParametricPlan,
  copyLegAToLegBValues,
  migrateLBracketValues,
  resolveDefinitionValues,
} from './index';

describe('lBracketPlan', () => {
  it('builds the 4x4 in default L-bracket with gusset and 4 mounting holes', () => {
    const res = buildParametricPlan(L_BRACKET_DEFINITION, {}, { componentId: 'comp-1' });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.summaryLines[0]).toContain('101.6 × 101.6 × 50.8 mm');
    expect(res.summaryLines[1]).toContain('4 mounting hole(s)');
    expect(res.input?.features.some((f) => f.name === 'Corner Gusset')).toBe(true);
  });

  it('supports independent Leg A and Leg B lengths, hole counts, diameters, offsets, and spacings', () => {
    const res = buildParametricPlan(
      L_BRACKET_DEFINITION,
      {
        legA: 120,
        legAHoles: 3,
        legAHoleDia: 8,
        legAHoleEdgeOffset: 20,
        legAHoleSpacing: 32,
        legB: 75,
        legBHoles: 1,
        legBHoleDia: 10,
        legBHoleEdgeOffset: 30,
        legBHoleSpacing: 25,
      },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(true);
    expect(res.summaryLines[0]).toContain('120 × 75 × 50.8 mm');
    expect(res.summaryLines[1]).toContain('Leg A: 3× Ø8 mm · Leg B: 1× Ø10 mm');
    const skA = res.input?.sketches.find((s) => s.name === 'Leg A Holes Sketch');
    const skB = res.input?.sketches.find((s) => s.name === 'Leg B Holes Sketch');
    expect(skA?.circles).toEqual([
      { x: 100, y: -25.4, d: 8 },
      { x: 68, y: -25.4, d: 8 },
      { x: 36, y: -25.4, d: 8 },
    ]);
    expect(skB?.circles).toEqual([{ x: 45, y: 25.4, d: 10 }]);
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

  it('rejects impossible Leg A or Leg B hole dimensions independently', () => {
    const badA = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legA: 40, legAHoles: 4, legAHoleSpacing: 30 },
      { componentId: 'comp-1' },
    );
    expect(badA.valid).toBe(false);
    expect(badA.errors[0]).toContain('Leg A holes');

    const badB = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legB: 45, legBHoles: 3, legBHoleSpacing: 24, legBHoleEdgeOffset: 15 },
      { componentId: 'comp-1' },
    );
    expect(badB.valid).toBe(false);
    expect(badB.errors[0]).toContain('Leg B holes');
  });

  it('reports per-leg hole overlap warnings and formats summary in active displayUnit', () => {
    const res = buildParametricPlan(
      L_BRACKET_DEFINITION,
      {
        legA: 101.6,
        legAHoles: 2,
        legAHoleDia: 12.7,
        legAHoleSpacing: 10.16,
        legB: 101.6,
        legBHoles: 2,
        legBHoleDia: 6.35,
        legBHoleSpacing: 25.4,
      },
      { componentId: 'comp-1', displayUnit: 'in' },
    );
    expect(res.valid).toBe(true);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('Leg A hole spacing (0.400 in)');
    expect(res.summaryLines[0]).toContain('4.000 × 4.000 × 2.000 in');
    expect(res.summaryLines[1]).toContain('Leg A: 2× Ø0.500 in');
    expect(res.summaryLines[1]).toContain('Leg B: 2× Ø0.250 in');
  });

  it('migrates legacy shared holeDia/holeEdgeOffset/holeSpacing values into Leg A and Leg B', () => {
    const migrated = migrateLBracketValues({
      legA: 90,
      legB: 80,
      holeDia: 7,
      holeEdgeOffset: 18,
      holeSpacing: 26,
      legBHoleDia: 11,
    });
    expect(migrated?.legAHoleDia).toBe(7);
    expect(migrated?.legBHoleDia).toBe(11);
    expect(migrated?.legAHoleEdgeOffset).toBe(18);
    expect(migrated?.legBHoleEdgeOffset).toBe(18);
    expect(migrated?.legAHoleSpacing).toBe(26);
    expect(migrated?.legBHoleSpacing).toBe(26);

    const resolved = resolveDefinitionValues(L_BRACKET_DEFINITION, {
      holeDia: 7,
      holeEdgeOffset: 18,
      holeSpacing: 26,
    });
    expect(resolved.legAHoleDia).toBe(7);
    expect(resolved.legBHoleDia).toBe(7);

    const plan = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legA: 90, legB: 80, holeDia: 7, holeEdgeOffset: 18, holeSpacing: 26 },
      { componentId: 'comp-1' },
    );
    expect(plan.valid).toBe(true);
    expect(plan.summaryLines[1]).toContain('Leg A: 2× Ø7 mm · Leg B: 2× Ø7 mm');
  });

  it('copies Leg A length and hole settings to Leg B via copyLegAToLegBValues', () => {
    const patch = copyLegAToLegBValues({
      legA: 135,
      legAHoles: 4,
      legAHoleDia: 6.5,
      legAHoleEdgeOffset: 16,
      legAHoleSpacing: 24,
      legB: 60,
      legBHoles: 1,
    });
    expect(patch).toEqual({
      legB: 135,
      legBHoles: 4,
      legBHoleDia: 6.5,
      legBHoleEdgeOffset: 16,
      legBHoleSpacing: 24,
    });
  });
});
