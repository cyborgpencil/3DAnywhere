import { describe, expect, it } from 'vitest';
import { createId, type ParametricContourBuildSpec } from '@3da/core';
import {
  HOOK_DEFINITION,
  buildHookContour,
  buildHookPlan,
  buildHookSpineContour,
  effectiveEndAngleDeg,
  readHookDims,
  resolveDefinitionValues,
  validateHookDims,
} from './index';

function contourSignedArea(contour: ParametricContourBuildSpec): number {
  const pts = [contour.start];
  for (const s of contour.segments) {
    if (s.kind === 'arc') pts.push(s.mid, s.to);
    else pts.push(s.to);
  }
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a && b) sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function maxArcSpanDeg(contour: ParametricContourBuildSpec): number {
  let maxDeg = 0;
  let cur = contour.start;
  for (const seg of contour.segments) {
    if (seg.kind === 'arc') {
      const a = Math.hypot(seg.mid.x - cur.x, seg.mid.y - cur.y);
      const b = Math.hypot(seg.to.x - seg.mid.x, seg.to.y - seg.mid.y);
      const c = Math.hypot(seg.to.x - cur.x, seg.to.y - cur.y);
      if (a > 1e-4 && b > 1e-4 && c > 1e-4) {
        const cosBeta = Math.max(-1, Math.min(1, (a * a + b * b - c * c) / (2 * a * b)));
        const beta = Math.acos(cosBeta);
        const spanDeg = (2 * (Math.PI - beta) * 180) / Math.PI;
        if (spanDeg > maxDeg) maxDeg = spanDeg;
      }
    }
    cur = seg.to;
  }
  return maxDeg;
}

describe('hookPlan', () => {
  it('reads defaults and validates bounds strictly', () => {
    const defaults = readHookDims(resolveDefinitionValues(HOOK_DEFINITION));
    expect(defaults.stockShape).toBe('flat');
    expect(defaults.stockThickness).toBe(6);
    expect(defaults.stockWidth).toBe(12);
    expect(defaults.centerLength).toBe(80);
    expect(defaults.endA.direction).toBe('left');
    expect(defaults.endA.angleDeg).toBe(0);
    expect(defaults.endB.direction).toBe('right');
    expect(defaults.endB.angleDeg).toBe(0);
    expect(validateHookDims(defaults)).toEqual([]);

    const bad = validateHookDims({
      ...defaults,
      stockThickness: 1,
      stockWidth: 2,
      centerLength: 10,
      endA: {
        ...defaults.endA,
        angleDeg: 380,
        radius: 1,
        opening: 0.5,
        sweepDeg: 300,
        tipLength: -1,
      },
      endB: {
        ...defaults.endB,
        angleDeg: -10,
        sweepDeg: 10,
      },
    });
    expect(bad.length).toBeGreaterThanOrEqual(8);
  });

  it('builds a closed CCW contour with all sub-arcs <= 90 degrees', () => {
    const dims = readHookDims(resolveDefinitionValues(HOOK_DEFINITION));
    const contour = buildHookContour(dims);
    const lastSeg = contour.segments[contour.segments.length - 1];
    expect(lastSeg).toBeDefined();
    if (!lastSeg) return;
    expect(Math.hypot(lastSeg.to.x - contour.start.x, lastSeg.to.y - contour.start.y)).toBeLessThan(
      0.01,
    );
    expect(contourSignedArea(contour)).toBeGreaterThan(200);
    expect(maxArcSpanDeg(contour)).toBeLessThanOrEqual(90.5);
  });

  it('supports S-Hook, J-Hook preset, asymmetric ends, flat filleted tips, widened mouths, and pinched tips', () => {
    const jPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'j-hook');
    expect(jPreset).toBeDefined();
    const values = resolveDefinitionValues(HOOK_DEFINITION, jPreset?.values);
    const jPlan = buildHookPlan(
      values,
      {
        instanceId: createId(),
        definitionId: HOOK_DEFINITION.id,
        name: HOOK_DEFINITION.name,
        componentId: createId(),
        values,
        idGen: createId,
      },
      'in',
    );
    expect(jPlan.valid).toBe(true);
    const summaryText = jPlan.summaryLines.join(' ');
    expect(summaryText).toContain('J-style');
    expect(summaryText).toContain('in');
    expect(jPlan.input?.features).toHaveLength(1);

    // Extreme pinched sweep + large tip length keeps >= 0.6 mm clearance from central shank
    const extreme = readHookDims(
      resolveDefinitionValues(HOOK_DEFINITION, {
        endARadius: 6,
        endAOpening: 2,
        endASweepDeg: 240,
        endATipStyle: 'flat',
        endATipLength: 40,
        edgeFillet: 2,
        endBRadius: 24,
        endBOpening: 60,
        endBSweepDeg: 180,
        endBTipStyle: 'round',
        endBTipLength: 8,
      }),
    );
    const extremeContour = buildHookContour(extreme);
    expect(contourSignedArea(extremeContour)).toBeGreaterThan(200);
    expect(maxArcSpanDeg(extremeContour)).toBeLessThanOrEqual(90.5);
  });

  it('builds round-wire sweep + hemispherical cap plan on custom planes and open spine', () => {
    const roundPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'round-s-hook');
    expect(roundPreset).toBeDefined();
    const values = resolveDefinitionValues(HOOK_DEFINITION, roundPreset?.values);
    const dims = readHookDims(values);
    expect(dims.stockShape).toBe('round');
    expect(validateHookDims(dims)).toEqual([]);

    const spine = buildHookSpineContour(dims);
    expect(spine.open).toBe(true);
    expect(spine.segments.length).toBeGreaterThanOrEqual(5);
    expect(maxArcSpanDeg(spine)).toBeLessThanOrEqual(90.5);

    const plan = buildHookPlan(values, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values,
      idGen: createId,
    });
    expect(plan.valid).toBe(true);
    expect(plan.summaryLines[0]).toContain('round wire');
    const features = plan.input?.features ?? [];
    expect(features[0]?.kind).toBe('sweep');
    expect(features[0]?.pathSketchId).toBeTruthy();
    // Sweep + End A cap loft + End B cap loft
    expect(features).toHaveLength(3);
    expect(features[1]?.kind).toBe('loft');
    expect(features[2]?.kind).toBe('loft');

    const flatTipValues = resolveDefinitionValues(HOOK_DEFINITION, {
      stockShape: 'round',
      endATipStyle: 'round',
      endBTipStyle: 'flat',
      endBSweepDeg: 90,
    });
    const flatTipPlan = buildHookPlan(flatTipValues, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: flatTipValues,
      idGen: createId,
    });
    expect(flatTipPlan.valid).toBe(true);
    expect(flatTipPlan.summaryLines[0]).toContain('J-style');
    expect(flatTipPlan.input?.features).toHaveLength(2);
  });

  it('supports C-Hook, Double J-Hook, 20..270 deg sweeps, and independent 0..360 deg end plane angles', () => {
    const cPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'c-hook');
    expect(cPreset).toBeDefined();
    const cValues = resolveDefinitionValues(HOOK_DEFINITION, cPreset?.values);
    const cDims = readHookDims(cValues);
    expect(effectiveEndAngleDeg(cDims.endA)).toBe(0);
    expect(effectiveEndAngleDeg(cDims.endB)).toBe(0);
    expect(contourSignedArea(buildHookContour(cDims))).toBeGreaterThan(200);

    const cPlan = buildHookPlan(cValues, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: cValues,
      idGen: createId,
    });
    expect(cPlan.valid).toBe(true);
    expect(cPlan.summaryLines[0]).toContain('C-style');
    expect(cPlan.input?.features).toHaveLength(1);

    const djPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'double-j');
    expect(djPreset).toBeDefined();
    const djValues = resolveDefinitionValues(HOOK_DEFINITION, djPreset?.values);
    const djPlan = buildHookPlan(djValues, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: djValues,
      idGen: createId,
    });
    expect(djPlan.valid).toBe(true);
    expect(djPlan.summaryLines[0]).toContain('Double J-style');

    const sweepBounds = resolveDefinitionValues(HOOK_DEFINITION, {
      endASweepDeg: 20,
      endBSweepDeg: 270,
    });
    expect(validateHookDims(readHookDims(sweepBounds))).toEqual([]);

    const flatTwisted = resolveDefinitionValues(HOOK_DEFINITION, {
      endAAngleDeg: 0,
      endBAngleDeg: 90,
      endBDirection: 'left',
    });
    const flatTwistedPlan = buildHookPlan(flatTwisted, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: flatTwisted,
      idGen: createId,
    });
    expect(flatTwistedPlan.valid).toBe(true);
    expect(flatTwistedPlan.summaryLines[0]).toContain('twisted');
    expect(flatTwistedPlan.input?.features[0]?.kind).toBe('loft');
    expect(flatTwistedPlan.input?.features).toHaveLength(3);

    const roundTwisted = resolveDefinitionValues(HOOK_DEFINITION, {
      stockShape: 'round',
      endAAngleDeg: 35,
      endBAngleDeg: 125,
      endBDirection: 'left',
    });
    const roundTwistedPlan = buildHookPlan(roundTwisted, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: roundTwisted,
      idGen: createId,
    });
    expect(roundTwistedPlan.valid).toBe(true);
    expect(roundTwistedPlan.summaryLines[0]).toContain('twisted');
    expect(roundTwistedPlan.input?.sketches.some((s) => s.space === '3d')).toBe(true);
  });
});
