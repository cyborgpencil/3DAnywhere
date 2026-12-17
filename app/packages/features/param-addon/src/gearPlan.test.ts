import { isFeatureEnabled, resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  buildParametricGhostPreview,
  buildParametricPlan,
  buildSpurGearContour,
  computeGearGeometry,
  computeGearTwistRad,
  readGearDims,
  resolveDefinitionValues,
} from './index';
import { filterVisibleLibraryDefinitions } from './paramPanelUtils';

describe('Parametric Involute Spur Gear geometry & plan', () => {
  it('computes exact ISO 53 dimensions for default 20T m1.5 NEMA 17 D-flat gear', () => {
    const vals = resolveDefinitionValues(GEAR_DEFINITION);
    const dims = readGearDims(vals);
    const geo = computeGearGeometry(dims);
    expect(geo.moduleMm).toBeCloseTo(1.5, 6);
    expect(geo.pitchDia).toBeCloseTo(30.0, 6);
    expect(geo.outsideDia).toBeCloseTo(33.0, 6);
    expect(geo.rootDia).toBeCloseTo(26.25, 6);
    expect(geo.baseDia).toBeCloseTo(30.0 * Math.cos((20 * Math.PI) / 180), 6);
    expect(geo.hasUndercutRisk).toBe(false);

    const plan = buildParametricPlan(GEAR_DEFINITION, vals, { componentId: 'c_main' });
    expect(plan.valid).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(plan.summaryLines[1]).toContain('Outside Ø 33 mm');
    expect(plan.input?.features[0]?.kind).toBe('loft');
    expect(plan.input?.features[1]?.name).toBe('Gear Shaft Bore');

    // Star-shaped contour with exact 33.0 mm tip radius at cardinal tooth angles (0, 90, 180, 270 deg).
    const contour = buildSpurGearContour(geo);
    const xs = [contour.start.x, ...contour.segments.map((s) => s.to.x)];
    const ys = [contour.start.y, ...contour.segments.map((s) => s.to.y)];
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(33.0, 3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(33.0, 3);

    const ghost = buildParametricGhostPreview(plan.input);
    expect(ghost.addTriangles).toBeGreaterThan(200);
    expect(ghost.cutTriangles).toBeGreaterThan(10);
  });

  it('supports pitch-diameter mode, 14.5 deg PA, ease backlash thinning, and undercut warnings', () => {
    const undercut = buildParametricPlan(
      GEAR_DEFINITION,
      { teeth: 12, profileShift: 0, pressureAngle: '20' },
      { componentId: 'c_main' },
    );
    expect(undercut.valid).toBe(true);
    expect(undercut.warnings.some((w) => /Undercut warning/i.test(w))).toBe(true);

    const shifted = buildParametricPlan(
      GEAR_DEFINITION,
      { teeth: 12, module: 2, profileShift: 0.35, pressureAngle: '20' },
      { componentId: 'c_main' },
    );
    expect(shifted.valid).toBe(true);
    expect(shifted.warnings).toEqual([]);

    const pitchDriven = computeGearGeometry(
      readGearDims({ sizeMode: 'pitch-diameter', pitchDia: 36, teeth: 24, pressureAngle: '14.5' }),
    );
    expect(pitchDriven.moduleMm).toBeCloseTo(1.5, 6);
    expect(pitchDriven.outsideDia).toBeCloseTo(39.0, 6);
    expect(pitchDriven.undercutMinTeeth).toBe(32);

    const tightGeo = computeGearGeometry(readGearDims({ easeBacklash: 0.05 }));
    const looseGeo = computeGearGeometry(readGearDims({ easeBacklash: 0.3 }));
    expect(tightGeo.pitchToothThickness - looseGeo.pitchToothThickness).toBeCloseTo(0.25, 6);
  });

  it('emits round, d-flat, keyway, hex bores, hub boss, and lightening holes and rejects invalid combos', () => {
    for (const boreType of ['round', 'd-flat', 'keyway', 'hex'] as const) {
      const plan = buildParametricPlan(
        GEAR_DEFINITION,
        {
          boreType,
          boreDia: 8,
          hubEnabled: true,
          hubDia: 18,
          hubLength: 6,
          lighteningHoles: 4,
          teeth: 28,
          toothChamfer: 0,
        },
        { componentId: 'c_main' },
      );
      expect(plan.valid, `${boreType}: ${plan.errors.join('; ')}`).toBe(true);
      expect(plan.input?.features[0]?.kind).toBeUndefined(); // unchamfered planar extrude
      expect(plan.input?.features.some((f) => f.name === 'Gear Hub Boss')).toBe(true);
      expect(plan.input?.features.some((f) => f.name === 'Lightening Holes')).toBe(true);
    }

    const oversizedBore = buildParametricPlan(
      GEAR_DEFINITION,
      { module: 1.5, teeth: 10, boreDia: 14 },
      { componentId: 'c_main' },
    );
    expect(oversizedBore.valid).toBe(false);
    expect(oversizedBore.errors.length).toBeGreaterThan(0);

    // Default-ON since Q-269; still gated by the paramBearingsGears flag (?flag-paramBearingsGears=0 opt-out)
    expect(isFeatureEnabled('paramBearingsGears')).toBe(true);
    expect(filterVisibleLibraryDefinitions([GEAR_DEFINITION])).toHaveLength(1);
    setFeatureFlagOverride('paramBearingsGears', false);
    expect(filterVisibleLibraryDefinitions([GEAR_DEFINITION])).toHaveLength(0);
    resetFeatureFlags();
  });

  it('computes ISO 53 helical & herringbone geometry, opposing hand twist, and symmetric chevron midplane', () => {
    const helicalGeoRh = computeGearGeometry(
      readGearDims({
        gearType: 'helical',
        helixAngle: 20,
        helixHand: 'right',
        module: 1.5,
        teeth: 20,
        faceWidth: 10,
      }),
    );
    const helicalGeoLh = computeGearGeometry(
      readGearDims({
        gearType: 'helical',
        helixAngle: 20,
        helixHand: 'left',
        module: 1.5,
        teeth: 20,
        faceWidth: 10,
      }),
    );
    const expectedMt = 1.5 / Math.cos((20 * Math.PI) / 180);
    expect(helicalGeoRh.normalModuleMm).toBeCloseTo(1.5, 6);
    expect(helicalGeoRh.transverseModuleMm).toBeCloseTo(expectedMt, 6);
    expect(helicalGeoRh.outsideDia).toBeCloseTo(20 * expectedMt + 3.0, 5);
    expect(helicalGeoRh.transverseAlphaRad).toBeGreaterThan((20 * Math.PI) / 180);
    expect(helicalGeoRh.undercutMinTeeth).toBeLessThan(17);
    expect(computeGearTwistRad(helicalGeoRh, 0)).toBe(0);
    expect(computeGearTwistRad(helicalGeoRh, 10)).toBeGreaterThan(0);
    expect(computeGearTwistRad(helicalGeoLh, 10)).toBeCloseTo(
      -computeGearTwistRad(helicalGeoRh, 10),
      6,
    );

    const herringboneGeo = computeGearGeometry(
      readGearDims({
        gearType: 'herringbone',
        helixAngle: 25,
        helixHand: 'right',
        module: 1.5,
        teeth: 20,
        faceWidth: 12,
      }),
    );
    expect(computeGearTwistRad(herringboneGeo, 0)).toBe(0);
    expect(computeGearTwistRad(herringboneGeo, 6)).toBeGreaterThan(0);
    expect(computeGearTwistRad(herringboneGeo, 12)).toBeCloseTo(0, 6);

    const spurGhost = buildParametricGhostPreview(
      buildParametricPlan(GEAR_DEFINITION, {}, { componentId: 'c_main' }).input,
    );
    const rhPlan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'helical', helixAngle: 20, helixHand: 'right', faceWidth: 10 },
      { componentId: 'c_main' },
    );
    const lhPlan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'helical', helixAngle: 20, helixHand: 'left', faceWidth: 10 },
      { componentId: 'c_main' },
    );
    const hbPlan = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'herringbone', helixAngle: 25, helixHand: 'right', faceWidth: 12 },
      { componentId: 'c_main' },
    );
    expect(rhPlan.valid).toBe(true);
    expect(hbPlan.valid).toBe(true);
    const hbSketches = hbPlan.input?.sketches ?? [];
    expect(hbSketches.some((s) => s.name.includes('Gear Mid Chevron'))).toBe(true);
    const rhGhost = buildParametricGhostPreview(rhPlan.input);
    const lhGhost = buildParametricGhostPreview(lhPlan.input);
    const hbGhost = buildParametricGhostPreview(hbPlan.input);
    expect(
      new Set([
        spurGhost.fingerprint,
        rhGhost.fingerprint,
        lhGhost.fingerprint,
        hbGhost.fingerprint,
      ]).size,
    ).toBe(4);

    const badHelix = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'helical', helixAngle: 60 },
      { componentId: 'c_main' },
    );
    expect(badHelix.valid).toBe(false);
    const thinHerringbone = buildParametricPlan(
      GEAR_DEFINITION,
      { gearType: 'herringbone', faceWidth: 1.6, toothChamfer: 0.3 },
      { componentId: 'c_main' },
    );
    expect(thinHerringbone.valid).toBe(false);
  });
});
