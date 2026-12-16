import { isFeatureEnabled } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  WORM_GEAR_DEFAULTS,
  buildParametricGhostPreview,
  buildParametricPlan,
  computeWormGearGeometry,
  readWormGearDims,
} from './index';

describe('Parametric Cylindrical Worm & Wheel math and plan', () => {
  it('computes exact defaults (m 1.5, z1=1, z2=30, q=10, 20 deg, right hand)', () => {
    const dims = readWormGearDims({ gearType: 'worm', ...WORM_GEAR_DEFAULTS });
    const geo = computeWormGearGeometry(dims);
    expect(geo.moduleMm).toBeCloseTo(1.5, 6);
    expect(geo.ratio).toBe(30);
    expect(geo.d1).toBeCloseTo(15.0, 6);
    expect(geo.d2).toBeCloseTo(45.0, 6);
    expect(geo.leadAngleDeg).toBeCloseTo((Math.atan(0.1) * 180) / Math.PI, 4);
    expect(geo.centerDistNomMm).toBeCloseTo(30.0, 6);
    expect(geo.centerDistEffMm).toBeCloseTo(30.2, 6);
    expect(geo.staticallySelfLocking).toBe(true);

    const plan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'worm', ...WORM_GEAR_DEFAULTS },
      { componentId: 'c_main' },
    );
    expect(plan.valid).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.summaryLines[0]).toContain('Ratio 30:1');
    expect(plan.summaryLines[2]).toContain('5.71°');
    expect(plan.summaryLines[2]).toContain('a=30 mm');
    expect(plan.summaryLines[2]).toContain('30.2 mm');
    expect(plan.warnings.some((w) => /not a dependable brake/i.test(w))).toBe(true);
    expect(plan.input?.features.some((f) => f.kind === 'loft')).toBe(true);
    expect(plan.input?.features.some((f) => f.kind === 'sweep' && Boolean(f.helix))).toBe(true);

    const ghost = buildParametricGhostPreview(plan.input);
    expect(ghost.addTriangles).toBeGreaterThan(200);
    expect(ghost.cutTriangles).toBeGreaterThan(10);
  });

  it('supports ratio drive, DP sizing, pitch-dia/lead-angle/center-dist overrides, and friction checks', () => {
    const ratioGeo = computeWormGearGeometry(
      readWormGearDims({ wormDriveMode: 'ratio', wormStarts: 2, wormTargetRatio: 15 }),
    );
    expect(ratioGeo.z2).toBe(30);
    expect(ratioGeo.ratio).toBe(15);

    const dpGeo = computeWormGearGeometry(readWormGearDims({ wormUnitMode: 'dp', wormDp: 16 }));
    expect(dpGeo.moduleMm).toBeCloseTo(25.4 / 16, 6);

    const pitchDiaGeo = computeWormGearGeometry(
      readWormGearDims({ wormQMode: 'pitch-dia', wormModule: 2, wormPitchDia: 25 }),
    );
    expect(pitchDiaGeo.q).toBeCloseTo(12.5, 6);

    const leadGeo = computeWormGearGeometry(
      readWormGearDims({ wormQMode: 'lead-angle', wormStarts: 2, wormLeadAngleDeg: 14 }),
    );
    expect(leadGeo.leadAngleDeg).toBeCloseTo(14, 4);
    expect(leadGeo.q).toBeCloseTo(2 / Math.tan((14 * Math.PI) / 180), 4);

    const cdGeo = computeWormGearGeometry(
      readWormGearDims({
        wormQMode: 'center-distance',
        wormModule: 2,
        wormWheelTeeth: 40,
        wormCenterDist: 50,
      }),
    );
    expect(cdGeo.q).toBeCloseTo(10, 6);
    expect(cdGeo.centerDistNomMm).toBeCloseTo(50, 6);

    const greasedPlan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'worm', wormFrictionMat: 'greased', wormStarts: 2, wormQ: '8' },
      { componentId: 'c_main' },
    );
    expect(greasedPlan.valid).toBe(true);
    expect(greasedPlan.warnings.some((w) => /WILL back-drive/i.test(w))).toBe(true);
  });

  it('emits separate or print-in-place frame and validates bore/quotient bounds', () => {
    const pipPlan = buildParametricPlan(
      GEAR_DEFINITION,
      {
        gearType: 'worm',
        wormBuildLayout: 'print-in-place',
        wormHand: 'left',
        wormStarts: 2,
        wormWheelTeeth: 24,
        wormBoreType: 'keyway',
        wormBoreDia: 6,
        wheelBoreType: 'hex',
        wheelBoreDia: 8,
        wormHubEnabled: true,
        wormHubDia: 10,
        wormHubLength: 5,
        wheelHubEnabled: true,
        wheelHubDia: 16,
        wheelHubLength: 5,
      },
      { componentId: 'c_main' },
    );
    expect(pipPlan.valid, pipPlan.errors.join('; ')).toBe(true);
    expect(pipPlan.input?.features.some((f) => f.name === 'Worm Pair Base Plate')).toBe(true);
    expect(pipPlan.input?.features.some((f) => f.name === 'Worm Shaft Journal')).toBe(true);
    expect(pipPlan.input?.features.some((f) => f.name === 'Wheel Shaft Journal')).toBe(true);

    const badQ = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'worm', wormQMode: 'center-distance', wormCenterDist: 12, wormWheelTeeth: 40 },
      { componentId: 'c_main' },
    );
    expect(badQ.valid).toBe(false);
    expect(badQ.errors.some((e) => /quotient q/i.test(e))).toBe(true);

    expect(isFeatureEnabled('paramBearingsGears')).toBe(false);
  });

  it('computes single-enveloping throated wheel formulas, overrides, validation, and ghost delta', () => {
    const cylPlan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'worm', ...WORM_GEAR_DEFAULTS },
      { componentId: 'c_main' },
    );
    const seVals = {
      gearType: 'worm',
      ...WORM_GEAR_DEFAULTS,
      wormType: 'single-enveloping',
    };
    const seGeo = computeWormGearGeometry(readWormGearDims(seVals));
    expect(seGeo.throatDiaMm).toBeCloseTo(48.0, 6);
    expect(seGeo.throatRadiusMm).toBeCloseTo(6.0, 6);
    expect(seGeo.effectiveWheelFaceWidthMm).toBeCloseTo(3 * Math.sqrt(11), 2);
    expect(seGeo.wheelOuterDiaMm).toBeCloseTo(49.5, 4);

    const sePlan = buildParametricPlan(GEAR_DEFINITION, seVals, { componentId: 'c_main' });
    expect(sePlan.valid, sePlan.errors.join('; ')).toBe(true);
    expect(sePlan.summaryLines[1]).toContain('Single-enveloping');
    expect(sePlan.summaryLines[1]).toContain('dt=48 mm');
    expect(sePlan.summaryLines[1]).toContain('rt=6 mm');
    expect(sePlan.summaryLines[1]).toContain('wrap=75°');

    const cylGhost = buildParametricGhostPreview(cylPlan.input);
    const seGhost = buildParametricGhostPreview(sePlan.input);
    expect(seGhost.fingerprint).not.toBe(cylGhost.fingerprint);

    const badThroat = buildParametricPlan(
      GEAR_DEFINITION,
      {
        ...seVals,
        wheelThroatOverride: true,
        wheelThroatDia: 55,
        wheelOutsideDia: 56,
      },
      { componentId: 'c_main' },
    );
    expect(badThroat.valid).toBe(false);
    expect(badThroat.errors.some((e) => /clips into/i.test(e))).toBe(true);
  });
});
