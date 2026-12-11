import type { ParametricContourBuildSpec, ParametricContourPoint } from '@3da/core';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3, type RuggedBoxDims } from './ruggedBoxDims';

export type GussetCtx = {
  readonly b: RuggedPlanBuilder;
  readonly c: RuggedBoxDims;
  readonly pT: number;
  readonly pB: number;
};

const POS = 'positive' as const;
const pt = (x: number, y: number): ParametricContourPoint => ({ x: r3(x), y: r3(y) });

/** Builds a closed polygonal contour from `[x, y]` points, collapsing consecutive duplicates. */
export function polyContour(raw: readonly [number, number][]): ParametricContourBuildSpec {
  const pts: ParametricContourPoint[] = [];
  for (const [rx, ry] of raw) {
    const next = pt(rx, ry);
    const prev = pts[pts.length - 1];
    if (!prev || Math.abs(prev.x - next.x) > 1e-4 || Math.abs(prev.y - next.y) > 1e-4) {
      pts.push(next);
    }
  }
  const first = pts[0] ?? pt(0, 0);
  const tail = pts[pts.length - 1];
  const closed =
    tail && Math.abs(tail.x - first.x) <= 1e-4 && Math.abs(tail.y - first.y) <= 1e-4
      ? pts.slice(0, -1)
      : pts;
  const start = closed[0] ?? first;
  const rest = [...closed.slice(1), start];
  return {
    start,
    segments: rest.map((to) => ({ kind: 'line' as const, to })),
  };
}

function latchRibContours(
  x: GussetCtx,
  which: 'bottom' | 'lid',
): readonly ParametricContourBuildSpec[] {
  const { c } = x;
  const k = c.k;
  const botH = c.bottomSlopeH >= 0.25 ? c.bottomSlopeH : 0;
  const botD = botH > 0 ? c.bottomSlopeD : 0;
  const ov = r3(Math.min(c.t * 0.5, 1.4));
  const earD = c.lipOff + 8 * k;
  const ribD = Math.min(Math.max(c.gussetDepth, c.lipOff + 1.5), earD - 1.2);
  if (which === 'bottom') {
    const earTopZ = Math.min(c.hb - 0.5, x.pB + 7 * k);
    const earBotZ = Math.max(botH + 1, x.pB - 5.5 * k);
    const taperZ = Math.max(botH, earBotZ - Math.max(0.5, earD - ribD));
    const base: [number, number][] =
      botH > 0
        ? [
            [botD - ribD, 0],
            [botD + 0.5, 0],
            [ov, botH],
          ]
        : [
            [-ribD, 0],
            [ov, 0],
          ];
    return [
      polyContour([
        ...base,
        [ov, earTopZ],
        [-earD, earTopZ],
        [-earD, earBotZ],
        [-ribD, taperZ],
        [-ribD, botH],
      ]),
    ];
  }
  const zTop = c.hb + c.ht;
  const topH = c.topSlopeH;
  const topD = c.topSlopeD;
  const zWallTop = zTop - topH;
  const earTopZ = Math.min(zWallTop - 0.5, x.pT + 5.5 * k);
  const taperZ = Math.min(zWallTop, earTopZ + Math.max(0.5, earD - ribD));
  const topCap: [number, number][] =
    topH > 0
      ? [
          [ov, zWallTop],
          [topD + 0.5, zTop],
          [topD - ribD, zTop],
          [-ribD, zWallTop],
        ]
      : [
          [ov, zTop],
          [-ribD, zTop],
        ];
  return [
    polyContour([
      [ov, c.hb],
      ...topCap,
      [-ribD, taperZ],
      [-earD, earTopZ],
      [-earD, c.hb + 2 * k],
      [-(earD - 2 * k), c.hb],
    ]),
  ];
}

function addRibExtrusions(
  b: RuggedPlanBuilder,
  body: 'bottom' | 'lid',
  namePrefix: string,
  planePrefix: string,
  xs: readonly number[],
  width: number,
  contours: readonly ParametricContourBuildSpec[],
): void {
  xs.forEach((xPos, idx) => {
    const planeId = b.plane('YZ', xPos, `${planePrefix} ${String(idx + 1)}`);
    b.step({
      body,
      name: `${namePrefix} ${String(idx + 1)}`,
      op: 'add',
      base: 'YZ',
      planeId,
      contours,
      distance: width,
      direction: POS,
    });
  });
}

/** Upright latch gusset ribs flanking both sides of each latch on bottom or lid. */
export function addLatchGussets(x: GussetCtx, which: 'bottom' | 'lid'): void {
  const { b, c } = x;
  if (c.latches === 0) return;
  const xs = c.latchCenters.flatMap((xc) => {
    const xa = xc - c.latchLen / 2;
    return [xa, xa + c.latchLen - c.earW];
  });
  const label = which === 'bottom' ? 'Catch Gusset' : 'Latch Gusset';
  addRibExtrusions(
    b,
    which,
    label,
    `Rugged ${label.toLowerCase()}`,
    xs,
    c.earW,
    latchRibContours(x, which),
  );
}

/** Upright rear hinge gusset ribs aligned with the outer bottom knuckles and center lid knuckle. */
export function addHingeGussets(x: GussetCtx, which: 'bottom' | 'lid'): void {
  const { b, c } = x;
  const k = c.k;
  const botH = c.bottomSlopeH >= 0.25 ? c.bottomSlopeH : 0;
  const botD = botH > 0 ? c.bottomSlopeD : 0;
  const ov = r3(Math.min(c.t * 0.5, 1.4));
  const earD = c.lipOff + 9 * k;
  const ribD = Math.min(Math.max(c.gussetDepth, c.lipOff + 1.5), earD - 1.2);
  if (which === 'bottom') {
    const flareZ = Math.max(botH + 1, c.hb - 9 * k);
    const taperZ = Math.max(botH, flareZ - Math.max(0.5, earD - ribD));
    const base: [number, number][] =
      botH > 0
        ? [
            [c.Ol - botD - 0.5, 0],
            [c.Ol - botD + ribD, 0],
            [c.Ol + ribD, botH],
          ]
        : [
            [c.Ol - ov, 0],
            [c.Ol + ribD, 0],
          ];
    const contour = polyContour([
      ...base,
      [c.Ol + ribD, taperZ],
      [c.Ol + earD, flareZ],
      [c.Ol + earD, c.hb],
      [c.Ol - ov, c.hb],
      ...(botH > 0 ? ([[c.Ol - ov, botH]] as [number, number][]) : []),
    ]);
    const xs = c.hingeCenters.flatMap((xc) => {
      const start = r3(xc - c.hingeLen / 2);
      return [start, r3(start + c.hingeLen - c.earW)];
    });
    addRibExtrusions(b, 'bottom', 'Hinge Gusset Bottom', 'Rugged bottom hinge gusset', xs, c.earW, [
      contour,
    ]);
    return;
  }
  const zTop = c.hb + c.ht;
  const topH = c.topSlopeH;
  const topD = c.topSlopeD;
  const zWallTop = zTop - topH;
  const flareZ = Math.min(zWallTop - 0.5, c.hb + 9 * k);
  const taperZ = Math.min(zWallTop, flareZ + Math.max(0.5, earD - ribD));
  const topCap: [number, number][] =
    topH > 0
      ? [
          [c.Ol + ribD, zWallTop],
          [c.Ol - topD + ribD, zTop],
          [c.Ol - topD - 0.5, zTop],
          [c.Ol - ov, zWallTop],
        ]
      : [
          [c.Ol + ribD, zTop],
          [c.Ol - ov, zTop],
        ];
  const contour = polyContour([
    [c.Ol - ov, c.hb],
    [c.Ol + earD, c.hb],
    [c.Ol + earD, flareZ],
    [c.Ol + ribD, taperZ],
    ...topCap,
  ]);
  const twoOnCenter = 2 * c.earW <= c.sw - 0.5;
  const xs = c.hingeCenters.flatMap((xc) => {
    const start = r3(xc - c.hingeLen / 2);
    return twoOnCenter ? [r3(start + c.sw), r3(start + 2 * c.sw - c.earW)] : [r3(start + c.sw)];
  });
  const w = twoOnCenter ? c.earW : c.sw;
  addRibExtrusions(b, 'lid', 'Hinge Gusset Top', 'Rugged top hinge gusset', xs, w, [contour]);
}
