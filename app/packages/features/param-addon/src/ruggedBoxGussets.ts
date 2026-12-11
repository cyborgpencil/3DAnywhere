import type { ParametricContourBuildSpec, ParametricContourPoint } from '@3da/core';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3, type RuggedBoxDims } from './ruggedBoxDims';

export type GussetCtx = {
  readonly b: RuggedPlanBuilder;
  readonly c: RuggedBoxDims;
  readonly pT: number;
  readonly pB: number;
  readonly hy: number;
};

const POS = 'positive' as const;
const pt = (x: number, y: number): ParametricContourPoint => ({ x: r3(x), y: r3(y) });

function polyContour(raw: readonly [number, number][]): ParametricContourBuildSpec {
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
  const ce = c.edgeChamfer >= 0.25 ? c.edgeChamfer : 0;
  const ov = r3(Math.min(c.t * 0.5, 1.4));
  const earD = c.lipOff + 8 * k;
  const ribD = Math.min(Math.max(c.gussetDepth, c.lipOff + 1.5), earD - 1.2);
  if (which === 'bottom') {
    const earTopZ = Math.min(c.hb - 0.5, x.pB + 7 * k);
    const earBotZ = Math.max(ce + 1, x.pB - 5.5 * k);
    const taperZ = Math.max(ce, earBotZ - Math.max(0.5, earD - ribD));
    const base: [number, number][] =
      ce > 0
        ? [
            [ce - ribD, 0],
            [ce + 0.5, 0],
            [ov, ce],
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
        [-ribD, ce],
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
  const ce = c.edgeChamfer >= 0.25 ? c.edgeChamfer : 0;
  const ov = r3(Math.min(c.t * 0.5, 1.4));
  const earD = c.lipOff + 9 * k;
  const ribD = Math.min(Math.max(c.gussetDepth, c.lipOff + 1.5), earD - 1.2);
  if (which === 'bottom') {
    const flareZ = Math.max(ce + 1, c.hb - 9 * k);
    const taperZ = Math.max(ce, flareZ - Math.max(0.5, earD - ribD));
    const base: [number, number][] =
      ce > 0
        ? [
            [c.Ol - ce - 0.5, 0],
            [c.Ol - ce + ribD, 0],
            [c.Ol + ribD, ce],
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
      ...(ce > 0 ? ([[c.Ol - ov, ce]] as [number, number][]) : []),
    ]);
    addRibExtrusions(
      b,
      'bottom',
      'Hinge Gusset Bottom',
      'Rugged bottom hinge gusset',
      [c.x0, c.x0 + c.hingeLen - c.earW],
      c.earW,
      [contour],
    );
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
  const xs = twoOnCenter ? [c.x0 + c.sw, c.x0 + 2 * c.sw - c.earW] : [c.x0 + c.sw];
  const w = twoOnCenter ? c.earW : c.sw;
  addRibExtrusions(b, 'lid', 'Hinge Gusset Top', 'Rugged top hinge gusset', xs, w, [contour]);
}

/** Sloped gusset braces flanking each lid handle post when both handle and gussets are enabled. */
export function addHandlePostGussets(x: GussetCtx): void {
  const { b, c } = x;
  if (!c.handle || !c.gussets) return;
  const k = c.k;
  const post = 5 * k;
  const reach = Math.min(c.gussetDepth, x.hy - post - c.topSlopeD - 1);
  if (reach < 1) return;
  const zTop = c.hb + c.ht;
  const ovTop = r3(Math.min(c.t * 0.4, 1));
  const gh = 6 * k;
  const front = polyContour([
    [x.hy - post - reach, zTop],
    [x.hy - post - reach, zTop - ovTop],
    [x.hy - post + 1, zTop - ovTop],
    [x.hy - post + 1, zTop + gh],
    [x.hy - post, zTop + gh],
  ]);
  const back = polyContour([
    [x.hy + post - 1, zTop + gh],
    [x.hy + post - 1, zTop - ovTop],
    [x.hy + post + reach, zTop - ovTop],
    [x.hy + post + reach, zTop],
    [x.hy + post, zTop + gh],
  ]);
  addRibExtrusions(
    b,
    'lid',
    'Handle Post Gusset',
    'Rugged handle post gusset',
    [c.hx0, c.hx0 + c.handleLen - post],
    post,
    [front, back],
  );
}
