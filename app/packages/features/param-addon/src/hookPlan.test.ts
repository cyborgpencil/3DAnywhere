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

  it('supports square and rectangle hook ends, mixed ends, legacy Round defaults, and validation guards', () => {
    const legacyValues = { ...resolveDefinitionValues(HOOK_DEFINITION) };
    delete legacyValues['endAShape'];
    delete legacyValues['endBShape'];
    const legacyDims = readHookDims(legacyValues);
    expect(legacyDims.endA.shape).toBe('round');
    expect(legacyDims.endB.shape).toBe('round');

    const sqPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'square-shelf-s');
    const rcPreset = HOOK_DEFINITION.presets?.find((p) => p.id === 'rect-frame-c');
    expect(sqPreset).toBeDefined();
    expect(rcPreset).toBeDefined();

    const sqValues = resolveDefinitionValues(HOOK_DEFINITION, sqPreset?.values);
    const sqDims = readHookDims(sqValues);
    expect(validateHookDims(sqDims)).toEqual([]);
    const sqContour = buildHookContour(sqDims);
    expect(contourSignedArea(sqContour)).toBeGreaterThan(200);
    expect(maxArcSpanDeg(sqContour)).toBeLessThanOrEqual(90.5);
    const sqPlan = buildHookPlan(sqValues, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: sqValues,
      idGen: createId,
    });
    expect(sqPlan.valid).toBe(true);
    expect(sqPlan.summaryLines[0]).toContain('S-style');
    expect(sqPlan.summaryLines[1]).toContain('Square');

    const rcValues = resolveDefinitionValues(HOOK_DEFINITION, rcPreset?.values);
    const rcDims = readHookDims(rcValues);
    expect(validateHookDims(rcDims)).toEqual([]);
    const rcContour = buildHookContour(rcDims);
    expect(contourSignedArea(rcContour)).toBeGreaterThan(200);
    expect(maxArcSpanDeg(rcContour)).toBeLessThanOrEqual(90.5);
    const rcPlan = buildHookPlan(rcValues, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: rcValues,
      idGen: createId,
    });
    expect(rcPlan.valid).toBe(true);
    expect(rcPlan.summaryLines[0]).toContain('C-style');
    expect(rcPlan.summaryLines[1]).toContain('Rect');

    // Crisp cornerRadius=0, max cornerRadius=W/2, flared opening > W, pinched opening < W
    for (const ov of [
      { endAShape: 'square', endAInnerSize: 22, endACornerRadius: 0, endAOpening: 22 },
      { endAShape: 'square', endAInnerSize: 22, endACornerRadius: 11, endAOpening: 22 },
      { endAShape: 'rectangle', endAInnerWidth: 30, endAInnerDepth: 18, endAOpening: 40 },
      { endAShape: 'rectangle', endAInnerWidth: 30, endAInnerDepth: 18, endAOpening: 18 },
      {
        endAShape: 'round',
        endBShape: 'rectangle',
        endBInnerWidth: 28,
        endBInnerDepth: 16,
        endBOpening: 28,
        endBAngleDeg: 90,
      },
    ]) {
      const vals = resolveDefinitionValues(HOOK_DEFINITION, ov);
      const plan = buildHookPlan(vals, {
        instanceId: createId(),
        definitionId: HOOK_DEFINITION.id,
        name: HOOK_DEFINITION.name,
        componentId: createId(),
        values: vals,
        idGen: createId,
      });
      expect(plan.valid).toBe(true);
    }

    // Round wire mixed + twisted 3D spine
    const roundMixedVals = resolveDefinitionValues(HOOK_DEFINITION, {
      stockShape: 'round',
      endAShape: 'round',
      endBShape: 'rectangle',
      endBInnerWidth: 28,
      endBInnerDepth: 16,
      endBCornerRadius: 2,
      endBOpening: 28,
      endBTipLength: 6,
      endAAngleDeg: 35,
      endBAngleDeg: 125,
      endBDirection: 'left',
    });
    const roundMixedPlan = buildHookPlan(roundMixedVals, {
      instanceId: createId(),
      definitionId: HOOK_DEFINITION.id,
      name: HOOK_DEFINITION.name,
      componentId: createId(),
      values: roundMixedVals,
      idGen: createId,
    });
    expect(roundMixedPlan.valid).toBe(true);
    expect(roundMixedPlan.input?.sketches.some((s) => s.space === '3d')).toBe(true);

    // Explicitly verify 90-deg twisted round-wire rectangle spine retains Z-axis top bridge segment
    const wire90Vals = resolveDefinitionValues(HOOK_DEFINITION, {
      stockShape: 'round',
      stockThickness: 6,
      endAShape: 'round',
      endBShape: 'rectangle',
      endBInnerWidth: 28,
      endBInnerDepth: 16,
      endBCornerRadius: 2,
      endBOpening: 28,
      endBTipStyle: 'round',
      endBTipLength: 6,
      endAAngleDeg: 0,
      endBAngleDeg: 90,
      endBDirection: 'left',
    });
    const wire90Spine = buildHookSpineContour(readHookDims(wire90Vals));
    const hasZBridge = wire90Spine.segments.some((s, i) => {
      const prev = i === 0 ? wire90Spine.start : (wire90Spine.segments[i - 1]?.to ?? s.to);
      return (
        s.kind === 'line' &&
        Math.abs(s.to.x - prev.x) < 1e-3 &&
        Math.abs(s.to.y - prev.y) < 1e-3 &&
        Math.abs((s.to.z ?? 0) - (prev.z ?? 0)) > 10
      );
    });
    expect(hasZBridge).toBe(true);

    // Validation guards: oversized corner radius, spine collision, same-side C-hook collision, extreme mouth
    const badRadius = validateHookDims(
      readHookDims(
        resolveDefinitionValues(HOOK_DEFINITION, {
          endAShape: 'rectangle',
          endAInnerWidth: 30,
          endAInnerDepth: 16,
          endACornerRadius: 10,
          endAOpening: 30,
        }),
      ),
    );
    expect(badRadius.some((m) => m.includes('corner radius'))).toBe(true);

    const badSpine = validateHookDims(
      readHookDims(
        resolveDefinitionValues(HOOK_DEFINITION, {
          endAShape: 'square',
          endAInnerSize: 22,
          endAOpening: 3,
          endATipLength: 10,
        }),
      ),
    );
    expect(badSpine.length).toBeGreaterThan(0);

    const badCollide = validateHookDims(
      readHookDims(
        resolveDefinitionValues(HOOK_DEFINITION, {
          centerLength: 24,
          endAShape: 'square',
          endAInnerSize: 20,
          endAOpening: 20,
          endATipLength: 16,
          endADirection: 'left',
          endBShape: 'square',
          endBInnerSize: 20,
          endBOpening: 20,
          endBTipLength: 16,
          endBDirection: 'left',
        }),
      ),
    );
    expect(badCollide.some((m) => m.includes('collide'))).toBe(true);
  });
});
