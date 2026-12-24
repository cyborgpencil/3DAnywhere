import { describe, expect, it } from 'vitest';
import {
  L_BRACKET_DEFINITION,
  buildParametricPlan,
  computeAutoFitLegValues,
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
    const hA = res.input?.features.find((f) => f.name === 'Leg A Holes')?.hole;
    const hB = res.input?.features.find((f) => f.name === 'Leg B Holes')?.hole;
    expect(hA?.pointsMm).toEqual([
      { x: 100, y: -25.4 },
      { x: 68, y: -25.4 },
      { x: 36, y: -25.4 },
    ]);
    expect(hB?.pointsMm).toEqual([{ x: 45, y: 25.4 }]);
    expect(hA?.facePlane?.normal).toEqual({ x: 0, y: 1, z: 0 });
    expect(hB?.facePlane?.normal).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('allows >2 holes and multi-row grids with no arbitrary cap and computes Auto-fit values', () => {
    const res = buildParametricPlan(
      L_BRACKET_DEFINITION,
      {
        width: 60,
        thickness: 6,
        legA: 260,
        legAHoles: 8,
        legAHoleRows: 2,
        legAHoleDia: 6.4,
        legAHoleEdgeOffset: 15,
        legAHoleSpacing: 28,
        legAHoleRowSpacing: 24,
        legAHoleType: 'counterbore',
        legAHoleCbDia: 11,
        legAHoleCbDepth: 3,
      },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(true);
    expect(res.summaryLines[1]).toContain("Leg A: 8×2 Ø6.4 mm C'bore");
    const hA = res.input?.features.find((f) => f.name === 'Leg A Holes')?.hole;
    expect(hA?.pointsMm).toHaveLength(16);
    expect(hA?.holeType).toBe('counterbore');
    expect(hA?.counterboreDiameterMm).toBe(11);
    expect(hA?.counterboreDepthMm).toBe(3);

    // Requesting tight spacing overflow -> clear inline message with max count, Auto-fit resolves
    const overflow = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legA: 101.6, legAHoles: 6, legAHoleEdgeOffset: 15, legAHoleSpacing: 22 },
      { componentId: 'comp-1' },
    );
    expect(overflow.valid).toBe(false);
    expect(overflow.errors[0]).toContain('max 4 fit at this spacing');

    const fitPatch = computeAutoFitLegValues(
      {
        legA: 101.6,
        legAHoles: 6,
        legAHoleDia: 9.525,
        legAHoleEdgeOffset: 15,
        legAHoleSpacing: 22,
      },
      'A',
    );
    const fitted = buildParametricPlan(
      L_BRACKET_DEFINITION,
      { legA: 101.6, legAHoles: 6, legAHoleDia: 9.525, ...fitPatch },
      { componentId: 'comp-1' },
    );
    expect(fitted.valid).toBe(true);
  });

  it('builds countersink (82/90/100/custom), counterdrill, and tapped hole features per leg', () => {
    const res = buildParametricPlan(
      L_BRACKET_DEFINITION,
      {
        legA: 140,
        legAHoles: 3,
        legAHoleType: 'countersink',
        legAHoleDia: 6.4,
        legAHoleCsDia: 12,
        legAHoleCsAnglePreset: 'custom',
        legAHoleCsCustomAngle: 82,
        legB: 120,
        legBHoles: 3,
        legBHoleType: 'counterdrill',
        legBHoleDia: 6.4,
        legBHoleCbDia: 11,
        legBHoleCbDepth: 2.5,
        legBHoleCsAnglePreset: '100',
      },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(true);
    const hA = res.input?.features.find((f) => f.name === 'Leg A Holes')?.hole;
    const hB = res.input?.features.find((f) => f.name === 'Leg B Holes')?.hole;
    expect(hA?.holeType).toBe('countersink');
    expect(hA?.countersinkAngleDeg).toBe(82);
    expect(hB?.holeType).toBe('counterdrill');
    expect(hB?.countersinkAngleDeg).toBe(100);
    expect(hB?.counterboreDepthMm).toBe(2.5);

    const tapped = buildParametricPlan(
      L_BRACKET_DEFINITION,
      {
        legA: 120,
        legAHoles: 3,
        legAHoleType: 'threaded',
        legAHoleThreadStandard: 'metric',
        legAHoleThreadMetricSize: 'M6',
        legAHoleThreadFit: 'standard',
      },
      { componentId: 'comp-1' },
    );
    expect(tapped.valid).toBe(true);
    const hTapped = tapped.input?.features.find((f) => f.name === 'Leg A Holes')?.hole;
    expect(hTapped?.holeType).toBe('threaded');
    expect(hTapped?.threadSpec?.sizeLabel).toBe('M6');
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
    expect(res.warnings[0]).toContain('Leg A holes are too close together (0.400 in');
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
      legAHoleRows: 2,
      legAHoleType: 'counterbore',
      legAHoleDia: 6.5,
      legAHoleEdgeOffset: 16,
      legAHoleSpacing: 24,
      legAHoleCbDia: 12,
      legAHoleCbDepth: 3,
      legB: 60,
      legBHoles: 1,
    });
    expect(patch).toEqual({
      legB: 135,
      legBHoles: 4,
      legBHoleRows: 2,
      legBHoleType: 'counterbore',
      legBHoleDia: 6.5,
      legBHoleEdgeOffset: 16,
      legBHoleSpacing: 24,
      legBHoleCbDia: 12,
      legBHoleCbDepth: 3,
    });
  });
});
