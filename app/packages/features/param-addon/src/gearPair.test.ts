import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  buildGearPlan,
  buildParametricGhostPreview,
  buildParametricPlan,
  computePairCenterDistance,
  formatPairRatio,
  resolveDefinitionValues,
  resolveMateHand,
} from './index';
import { readGearDims } from './gearInvolute';

function makeMeta(values: Readonly<Record<string, number | string | boolean>>) {
  let seq = 0;
  return {
    instanceId: 'gear-pair-inst',
    definitionId: 'gear',
    name: 'GearPairTest',
    componentId: 'comp-1',
    values,
    idGen: () => `id_${String(++seq)}`,
  };
}

describe('Parametric Rack & Mating-Pair Gear Plan Builder', () => {
  it('builds a valid linear rack plan (60 mm, m1.5, mounting holes, 12 teeth)', () => {
    const vals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'rack',
      module: 1.5,
      rackLength: 60,
      rackHeight: 10,
      rackMountHoles: true,
      rackIncludePinion: false,
    });
    const plan = buildGearPlan(vals, makeMeta(vals));
    expect(plan.valid, plan.errors.join('; ')).toBe(true);
    expect(plan.summaryLines[0]).toContain('Linear Rack');
    expect(plan.summaryLines[0]).toContain('12 teeth');
    expect(plan.summaryLines[0]).toContain('Pitch 4.71 mm');
    expect(plan.summaryLines[1]).toContain('2 M3 end holes');
    expect(plan.summaryLines[2]).toContain('1 watertight solid');
    const bodies = plan.input?.features.filter((f) => f.op === 'new').map((f) => f.name);
    expect(bodies).toEqual(['Linear Rack']);
  });

  it('adds a properly phased meshing spur pinion when rackIncludePinion is enabled', () => {
    const vals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'rack',
      module: 1.5,
      teeth: 20,
      rackLength: 60,
      rackHeight: 10,
      rackIncludePinion: true,
      easeBacklash: 0.15,
    });
    const plan = buildGearPlan(vals, makeMeta(vals));
    expect(plan.valid, plan.errors.join('; ')).toBe(true);
    expect(plan.summaryLines[2]).toContain('2 watertight solids (Rack + 20T Pinion)');
    const bodies = plan.input?.features.filter((f) => f.op === 'new').map((f) => f.name);
    expect(bodies).toEqual(['Linear Rack', 'Pinion Spur Teeth']);
  });

  it('rejects rack heights too thin to leave backing under tooth roots', () => {
    const vals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'rack',
      module: 2,
      rackHeight: 5,
    });
    const plan = buildGearPlan(vals, makeMeta(vals));
    expect(plan.valid).toBe(false);
    expect(plan.errors.some((e) => e.includes('Rack height'))).toBe(true);
  });

  it('builds 20T:40T m1.5 spur mating pair at 45.00 mm + ease center distance + shaft plate', () => {
    const { nominalMm, centerMm } = computePairCenterDistance(1.5, 20, 40, 0.15);
    expect(nominalMm).toBeCloseTo(45.0, 5);
    expect(centerMm).toBeCloseTo(45.15, 5);
    expect(formatPairRatio(20, 40)).toBe('1:2.00');

    const vals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'spur',
      pairEnabled: true,
      pairTeeth2: 40,
      pairIncludePlate: true,
      pairPlateThickness: 4,
      module: 1.5,
      teeth: 20,
      easeBacklash: 0.15,
      boreType: 'round',
      boreDia: 5,
    });
    const plan = buildGearPlan(vals, makeMeta(vals));
    expect(plan.valid, plan.errors.join('; ')).toBe(true);
    expect(plan.summaryLines[0]).toContain('20T : 40T');
    expect(plan.summaryLines[0]).toContain('Ratio 1:2.00');
    expect(plan.summaryLines[1]).toContain('Center 45.15 mm');
    expect(plan.summaryLines[2]).toContain('3 watertight solids + Shaft plate');
    const bodies = plan.input?.features.filter((f) => f.op === 'new').map((f) => f.name);
    expect(bodies).toEqual(['Gear 1 Spur Teeth', 'Gear 2 Spur Teeth', 'Shaft Mounting Plate']);
  });

  it('mirrors helix hand for helical mating pairs and computes transverse center distance', () => {
    const dims = readGearDims({ gearType: 'helical', helixAngle: 20, helixHand: 'right' });
    expect(resolveMateHand(dims)).toBe('left');
    const mt = 1.5 / Math.cos((20 * Math.PI) / 180);
    const vals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'helical',
      helixAngle: 20,
      helixHand: 'right',
      pairEnabled: true,
      pairTeeth2: 30,
      module: 1.5,
      teeth: 20,
      easeBacklash: 0.15,
      boreType: 'round',
      boreDia: 5,
    });
    const plan = buildGearPlan(vals, makeMeta(vals));
    expect(plan.valid, plan.errors.join('; ')).toBe(true);
    expect(plan.summaryLines[0]).toContain('Mirrored RH+LH 20°');
    const expectedCenter = (mt * 50) / 2 + 0.15;
    expect(plan.summaryLines[1]).toContain(`Center ${expectedCenter.toFixed(2)} mm`);
  });

  it('produces distinct live ghost meshes for rack and mating pair', () => {
    const rackVals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'rack',
      rackIncludePinion: true,
    });
    const pairVals = resolveDefinitionValues(GEAR_DEFINITION, {
      gearType: 'spur',
      pairEnabled: true,
      pairTeeth2: 40,
      pairIncludePlate: true,
    });
    const rackPlan = buildParametricPlan(GEAR_DEFINITION, rackVals, { componentId: 'comp-1' });
    const pairPlan = buildParametricPlan(GEAR_DEFINITION, pairVals, { componentId: 'comp-1' });
    expect(rackPlan.input).not.toBeNull();
    expect(pairPlan.input).not.toBeNull();
    if (!rackPlan.input || !pairPlan.input) return;
    const rackGhost = buildParametricGhostPreview(rackPlan.input);
    const pairGhost = buildParametricGhostPreview(pairPlan.input);
    expect(rackGhost.meshes.length).toBeGreaterThan(0);
    expect(pairGhost.meshes.length).toBeGreaterThan(0);
    expect(rackGhost.addTriangles).toBeGreaterThan(0);
    expect(pairGhost.addTriangles).toBeGreaterThan(0);
    expect(rackGhost.fingerprint).not.toBe(pairGhost.fingerprint);
  });
});
