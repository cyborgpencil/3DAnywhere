import { describe, expect, it } from 'vitest';
import { createId } from '@3da/core';
import {
  GRIP_CYLINDER_DEFINITION,
  buildGripCylinderPlan,
  buildGripRingSections,
  buildParametricGhostPreview,
  evaluateTileRelief,
  getGripTileSpec,
  listGripTileSpecs,
  registerGripTile,
  resolveDefinitionValues,
  resolveGripPattern,
  validateGripPattern,
} from './index';

describe('grip pattern infrastructure and test cylinder', () => {
  it('registers built-in tiles and supports pure-data extension tiles', () => {
    const ids = listGripTileSpecs().map((t) => t.id);
    expect(ids).toContain('diamond');
    expect(ids).toContain('heart');
    expect(ids).toContain('ridges');
    expect(ids).toContain('dots');
    expect(ids).toContain('none');

    const heart = getGripTileSpec('heart');
    expect(heart.rowStagger).toBe(0.5);
    expect(heart.contour).not.toBeNull();
    expect(heart.polygon?.length).toBeGreaterThanOrEqual(8);
    // Point-up contour: apex near +0.43, body inside, bottom lobes inside, cleft/above outside.
    expect(evaluateTileRelief(heart, 0, 0.32)).toBeGreaterThan(0.2);
    expect(evaluateTileRelief(heart, 0, 0.08)).toBeGreaterThan(0.9);
    expect(evaluateTileRelief(heart, 0.21, -0.2)).toBeGreaterThan(0.5);
    expect(evaluateTileRelief(heart, -0.21, -0.2)).toBeGreaterThan(0.5);
    expect(evaluateTileRelief(heart, 0, -0.35)).toBeLessThanOrEqual(heart.valleyBias + 1e-6);
    expect(evaluateTileRelief(heart, 0, 0.48)).toBeLessThanOrEqual(heart.valleyBias + 1e-6);
    expect(evaluateTileRelief(heart, 0.2, -0.15)).toBeCloseTo(
      evaluateTileRelief(heart, -0.2, -0.15),
      6,
    );

    const heartSpec = resolveGripPattern(28, 39.25, {
      pattern: 'heart',
      relief: 'raised',
      spacingMode: 'pitch',
      pitchAroundMm: 2,
      countAround: 88,
      pitchAlongMm: 2,
      rows: 12,
      depthMm: 0.5,
      helixAngleDeg: 0,
      bandStartMm: 2,
      bandHeightMm: 35,
      marginBottomMm: 1.5,
      marginTopMm: 1.5,
    });
    const heartSections = buildGripRingSections(heartSpec);
    expect(heartSections.length).toBeGreaterThan(8);

    const chevron = registerGripTile({
      id: 'chevron-test',
      label: 'Chevron Test',
      contour: {
        start: { x: -0.4, y: -0.35 },
        segments: [
          { kind: 'line', to: { x: 0, y: 0.35 } },
          { kind: 'line', to: { x: 0.4, y: -0.35 } },
          { kind: 'line', to: { x: 0, y: -0.05 } },
          { kind: 'line', to: { x: -0.4, y: -0.35 } },
        ],
      },
      rowStagger: 0.5,
      bevelFraction: 0.2,
      helixMode: 'twist',
      samplesPerTile: 2,
      slicesPerRow: 2,
      valleyBias: 0.08,
    });
    expect(chevron.polygon?.length).toBeGreaterThanOrEqual(4);
    expect(evaluateTileRelief(getGripTileSpec('chevron-test'), 0, 0.12)).toBeGreaterThan(0.5);

    const spec = resolveGripPattern(28, 39.25, {
      pattern: 'chevron-test',
      relief: 'raised',
      spacingMode: 'pitch',
      pitchAroundMm: 3,
      countAround: 50,
      pitchAlongMm: 3,
      rows: 10,
      depthMm: 0.5,
      helixAngleDeg: 0,
      bandStartMm: 2,
      bandHeightMm: 35,
      marginBottomMm: 1.5,
      marginTopMm: 1.5,
    });
    const sections = buildGripRingSections(spec);
    expect(sections.length).toBeGreaterThan(6);
    expect(sections[0]?.pointsMm.length).toBe(spec.ringPointCount);
  });

  it('computes MakerWorld-scale 56 mm raised diamond defaults and rejects invalid bounds', () => {
    const vals = resolveDefinitionValues(GRIP_CYLINDER_DEFINITION);
    const plan = buildGripCylinderPlan(vals, {
      instanceId: createId(),
      definitionId: GRIP_CYLINDER_DEFINITION.id,
      name: GRIP_CYLINDER_DEFINITION.name,
      componentId: createId(),
      values: vals,
      idGen: createId,
    });
    expect(plan.valid).toBe(true);
    expect(plan.summaryLines.join(' ')).toContain('88');
    expect(plan.input?.features).toHaveLength(1);
    expect(plan.input?.features[0]?.kind).toBe('loft');

    const badSpec = resolveGripPattern(6, 20, {
      pattern: 'diamond',
      relief: 'cut',
      spacingMode: 'count',
      pitchAroundMm: 2,
      countAround: 24,
      pitchAlongMm: 2,
      rows: 6,
      depthMm: 4.5,
      helixAngleDeg: 35,
      bandStartMm: 10,
      bandHeightMm: 12,
      marginBottomMm: 6,
      marginTopMm: 6,
    });
    const errs = validateGripPattern(badSpec);
    expect(errs.length).toBeGreaterThanOrEqual(2);
  });

  it('produces crisp high-detail ghost previews that change on pattern and parameter edits', () => {
    const makeGhost = (overrides: Record<string, number | string | boolean>) => {
      const vals = resolveDefinitionValues(GRIP_CYLINDER_DEFINITION, overrides);
      const plan = buildGripCylinderPlan(vals, {
        instanceId: 'grip-1',
        definitionId: GRIP_CYLINDER_DEFINITION.id,
        name: GRIP_CYLINDER_DEFINITION.name,
        componentId: 'c_main',
        values: vals,
        idGen: createId,
      });
      expect(plan.valid).toBe(true);
      return buildParametricGhostPreview(plan.input);
    };

    const gDiamond = makeGhost({});
    const gHeart = makeGhost({ gripPattern: 'heart', gripHelixDeg: 0 });
    const gRidges = makeGhost({ gripPattern: 'ridges' });
    const gDots = makeGhost({ gripPattern: 'dots' });
    const gCut = makeGhost({ gripRelief: 'cut' });
    const gNone = makeGhost({ gripPattern: 'none' });

    expect(gDiamond.addTriangles).toBeGreaterThan(4000);
    expect(gHeart.addTriangles).toBeGreaterThan(4000);
    expect(
      new Set([
        gDiamond.fingerprint,
        gHeart.fingerprint,
        gRidges.fingerprint,
        gDots.fingerprint,
        gCut.fingerprint,
        gNone.fingerprint,
      ]).size,
    ).toBe(6);
  });
});
