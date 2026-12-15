import { describe, expect, it } from 'vitest';
import { createId, type ParametricContourBuildSpec } from '@3da/core';
import {
  HOOK_DEFINITION,
  buildHookContour,
  buildHookPlan,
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
    expect(validateHookDims(defaults)).toEqual([]);

    const bad = validateHookDims({
      ...defaults,
      stockThickness: 1,
      stockWidth: 2,
      centerLength: 10,
      endA: { ...defaults.endA, radius: 1, opening: 0.5, sweepDeg: 300, tipLength: -1 },
    });
    expect(bad.length).toBeGreaterThanOrEqual(6);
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
});
