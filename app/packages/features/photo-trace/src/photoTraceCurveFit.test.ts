import { describe, expect, it } from 'vitest';
import { applyParallaxCompensation, fitPhotoTracePrimitives } from './photoTraceCurveFit';
import type { PhotoTracePathMm } from './photoTraceTypes';

function makeCirclePath(cx: number, cy: number, r: number, n = 36): PhotoTracePathMm {
  const pointsMm = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  return {
    kind: 'inside',
    closed: true,
    pointsMm,
    sketchPointsMm: pointsMm.map((p) => ({ x: p.x - 100, y: 75 - p.y })),
  };
}

function makeRoundedRectPath(
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number,
): PhotoTracePathMm {
  const pts: { x: number; y: number }[] = [];
  const corners: readonly [number, number, number, number][] = [
    [x0 + w - r, y0 + r, -Math.PI / 2, 0],
    [x0 + w - r, y0 + h - r, 0, Math.PI / 2],
    [x0 + r, y0 + h - r, Math.PI / 2, Math.PI],
    [x0 + r, y0 + r, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= 6; i += 1) {
      const a = a0 + ((a1 - a0) * i) / 6;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  }
  return {
    kind: 'outside',
    closed: true,
    pointsMm: pts,
    sketchPointsMm: pts.map((p) => ({ x: p.x - 100, y: 75 - p.y })),
  };
}

function makeOrganicSplinePath(): PhotoTracePathMm {
  const pts = Array.from({ length: 14 }, (_, i) => {
    const x = 10 + i * 5;
    const y = 40 + Math.sin(i * 0.6) * 8 + Math.cos(i * 0.25) * 3;
    return { x, y };
  });
  return {
    kind: 'centerline',
    closed: false,
    pointsMm: pts,
    sketchPointsMm: pts.map((p) => ({ x: p.x - 100, y: 75 - p.y })),
  };
}

describe('photoTraceCurveFit & parallax compensation', () => {
  it('fits true circles, straight lines, arcs, and smooth splines into CAD primitives', () => {
    const circle = makeCirclePath(100, 75, 10);
    const rounded = makeRoundedRectPath(50, 50, 100, 50, 8);
    const organic = makeOrganicSplinePath();

    const fittedCircle = fitPhotoTracePrimitives([circle], 0.35);
    expect(fittedCircle).toHaveLength(1);
    const cPrim = fittedCircle[0];
    expect(cPrim?.kind).toBe('circle');
    if (cPrim?.kind === 'circle') {
      expect(Math.abs(cPrim.center.x - 100)).toBeLessThan(0.1);
      expect(Math.abs(cPrim.center.y - 75)).toBeLessThan(0.1);
      expect(Math.abs(cPrim.radiusMm - 10)).toBeLessThan(0.15);
    }

    const fittedRounded = fitPhotoTracePrimitives([rounded], 0.25);
    expect(fittedRounded.some((p) => p.kind === 'line')).toBe(true);
    expect(fittedRounded.some((p) => p.kind === 'arc')).toBe(true);

    const fittedOrganic = fitPhotoTracePrimitives([organic], 0.15);
    expect(fittedOrganic.some((p) => p.kind === 'spline')).toBe(true);
  });

  it('scales coordinates and circle/arc radii cleanly via applyParallaxScale when Z-offset != 0', () => {
    const circle = makeCirclePath(120, 75, 20);
    const prims = fitPhotoTracePrimitives([circle], 0.35);
    const adjusted = applyParallaxCompensation(200, 150, [circle], prims, 20, 400);

    expect(adjusted.scale).toBeCloseTo(0.95, 5);
    const scaledCircle = adjusted.primitives[0];
    expect(scaledCircle?.kind).toBe('circle');
    if (scaledCircle?.kind === 'circle') {
      expect(scaledCircle.center.x).toBeCloseTo(100 + 20 * 0.95, 3);
      expect(scaledCircle.radiusMm).toBeCloseTo(19, 3);
    }
  });
});
