import type { ParametricContourBuildSpec, ParametricContourSegment } from '@3da/core';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import {
  boreRadiusAt,
  computeThreadToothProfile,
  sideThreadGeometry,
  type TophatGeometry,
} from './tophatBracketDims';

export const BODY = 'tophat';
export const POS = 'positive' as const;

export type V3 = { readonly x: number; readonly y: number; readonly z: number };
type Pt = readonly [number, number];

export const v3 = (x: number, y: number, z: number): V3 => ({ x: r3(x), y: r3(y), z: r3(z) });

export function polyContour(pts: readonly Pt[]): ParametricContourBuildSpec {
  const first = pts[0] ?? [0, 0];
  return {
    start: { x: first[0], y: first[1] },
    segments: [
      ...pts.slice(1).map((p) => ({ kind: 'line' as const, to: { x: r3(p[0]), y: r3(p[1]) } })),
      { kind: 'line' as const, to: { x: first[0], y: first[1] } },
    ],
  };
}

export function line(x: number, y: number): ParametricContourSegment {
  return { kind: 'line', to: { x: r3(x), y: r3(y) } };
}

export function arc(mx: number, my: number, x: number, y: number): ParametricContourSegment {
  return { kind: 'arc', mid: { x: r3(mx), y: r3(my) }, to: { x: r3(x), y: r3(y) } };
}
type HoleKind = 'through' | 'countersunk' | 'counterbore';

/** Half-profile (u along the hole axis, v radial) revolved about the axis to cut a round hole. */
function holeContour(
  kind: HoleKind,
  r: number,
  length: number,
  headR: number,
  boreDepth: number,
): ParametricContourBuildSpec {
  const e = 1.5;
  if (kind === 'countersunk' && headR > r + 0.05) {
    const cone = headR - r;
    return polyContour([
      [-e, 0],
      [-e, headR + e],
      [0, headR],
      [cone, r],
      [length, r],
      [length, 0],
    ]);
  }
  if (kind === 'counterbore' && headR > r + 0.05) {
    return polyContour([
      [-e, 0],
      [-e, headR],
      [boreDepth, headR],
      [boreDepth, r],
      [length, r],
      [length, 0],
    ]);
  }
  return polyContour([
    [-e, 0],
    [-e, r],
    [length, r],
    [length, 0],
  ]);
}

function emitRevolveHole(
  b: RuggedPlanBuilder,
  name: string,
  origin: V3,
  axisDir: V3,
  normal: V3,
  contour: ParametricContourBuildSpec,
  length: number,
): void {
  const planeId = b.customPlane(`${name} Plane`, {
    originMm: origin,
    xAxis: axisDir,
    normal,
  });
  b.revolveStep({
    body: BODY,
    name,
    op: 'cut',
    base: 'XY',
    planeId,
    axisLine: { start: { x: -3, y: 0 }, end: { x: r3(length + 3), y: 0 } },
    contours: [contour],
  });
}

/** Slot outline (true semicircular ends) of overall length `len` and width `w` starting at x0. */
function slotContour(len: number, w: number, x0: number): ParametricContourBuildSpec {
  const r = w / 2;
  const L = Math.max(len, w + 0.2);
  const xa = x0 + r;
  const xb = x0 + L - r;
  return {
    start: { x: r3(xa), y: r3(-r) },
    segments: [line(xb, -r), arc(x0 + L, 0, xb, r), line(xa, r), arc(x0, 0, xa, -r)],
  };
}

export function emitZHoles(b: RuggedPlanBuilder, g: TophatGeometry): void {
  const d = g.dims;
  if (d.bottomHoleType === 'none' || d.bottomHoleCount <= 0) return;
  const t = g.zFlangeTop;
  const len = t + 1;
  for (let i = 0; i < d.bottomHoleCount; i += 1) {
    const th = ((d.bottomHoleStartAngle + (360 * i) / d.bottomHoleCount) * Math.PI) / 180;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const x = g.boltRadius * c;
    const y = g.boltRadius * s;
    const label = `Z Hole ${String(i + 1)}`;
    const r = d.bottomHoleDia / 2;
    if (d.bottomHoleType === 'slotted') {
      const planeId = b.customPlane(`${label} Plane`, {
        originMm: v3(x, y, t + 1),
        xAxis: v3(c, s, 0),
        normal: v3(0, 0, -1),
      });
      b.step({
        body: BODY,
        name: `${label} Slot`,
        op: 'cut',
        base: 'XY',
        planeId,
        contours: [slotContour(d.bottomSlotLength, d.bottomHoleDia, -d.bottomSlotLength / 2)],
        distance: r3(t + 2),
        direction: POS,
      });
      continue;
    }
    if (d.bottomHoleType === 'keyhole') {
      const planeId = b.customPlane(`${label} Plane`, {
        originMm: v3(x, y, t + 1),
        xAxis: v3(-s, c, 0),
        normal: v3(0, 0, -1),
      });
      b.step({
        body: BODY,
        name: `${label} Head`,
        op: 'cut',
        base: 'XY',
        planeId,
        circles: [{ x: 0, y: 0, d: d.bottomCboreDia }],
        distance: r3(t + 2),
        direction: POS,
      });
      b.step({
        body: BODY,
        name: `${label} Slot`,
        op: 'cut',
        base: 'XY',
        planeId,
        contours: [slotContour(d.bottomSlotLength, d.bottomHoleDia, 0)],
        distance: r3(t + 2),
        direction: POS,
      });
      continue;
    }
    const kind: HoleKind =
      d.bottomHoleType === 'countersunk'
        ? 'countersunk'
        : d.bottomHoleType === 'counterbore'
          ? 'counterbore'
          : 'through';
    const headR = (kind === 'countersunk' ? d.bottomCskDia : d.bottomCboreDia) / 2;
    emitRevolveHole(
      b,
      label,
      v3(x, y, t),
      v3(0, 0, -1),
      v3(c, s, 0),
      holeContour(kind, r, len, headR, d.bottomCboreDepth),
      len,
    );
  }
}

export type SideThreadJob = {
  readonly origin: V3;
  readonly axis: V3;
  readonly xAxis: V3;
  readonly normal: V3;
  readonly span: number;
};

export function emitSideHoles(b: RuggedPlanBuilder, g: TophatGeometry): SideThreadJob[] {
  const d = g.dims;
  const jobs: SideThreadJob[] = [];
  if (d.topSideHoleType === 'none' || d.topSideHoleCount <= 0) return jobs;
  const zc = r3(g.zFlangeTop + g.zHoleHeight);
  const frac = g.dims.topHeight > 0 ? g.zHoleHeight / g.dims.topHeight : 0;
  const rs = r3(g.rHubBase + (g.rHubTop - g.rHubBase) * frac);
  const wall = rs - boreRadiusAt(g.bore, zc);
  const len = r3(wall + 1.5);
  const threadGeom = d.topSideHoleType === 'threaded' ? sideThreadGeometry(d) : null;
  for (let i = 0; i < d.topSideHoleCount; i += 1) {
    const ph = ((d.topSideHoleStartAngle + (360 * i) / d.topSideHoleCount) * Math.PI) / 180;
    const c = Math.cos(ph);
    const s = Math.sin(ph);
    const origin = v3(rs * c, rs * s, zc);
    const inward = v3(-c, -s, 0);
    const label = `Side Hole ${String(i + 1)}`;
    if (d.topSideHoleType === 'slotted') {
      const planeId = b.customPlane(`${label} Plane`, {
        originMm: v3(rs * c + c * 1, rs * s + s * 1, zc),
        xAxis: v3(0, 0, 1),
        normal: inward,
      });
      b.step({
        body: BODY,
        name: `${label} Slot`,
        op: 'cut',
        base: 'XY',
        planeId,
        contours: [slotContour(d.topSideSlotLength, d.topSideHoleDia, -d.topSideSlotLength / 2)],
        distance: r3(len + 1),
        direction: POS,
      });
      continue;
    }
    const kind: HoleKind =
      d.topSideHoleType === 'countersunk'
        ? 'countersunk'
        : d.topSideHoleType === 'counterbore'
          ? 'counterbore'
          : 'through';
    const r = (threadGeom ? threadGeom.nutMinorDiaMm : d.topSideHoleDia) / 2;
    const headR = (kind === 'countersunk' ? d.topSideCskDia : d.topSideCboreDia) / 2;
    emitRevolveHole(
      b,
      label,
      origin,
      inward,
      v3(0, 0, 1),
      holeContour(kind, r, len, headR, d.topSideCboreDepth),
      len,
    );
    if (threadGeom) {
      jobs.push({
        origin,
        axis: inward,
        xAxis: v3(0, 0, 1),
        normal: v3(s, -c, 0),
        span: r3(Math.max(0.8, wall - 0.4)),
      });
    }
  }
  return jobs;
}

function toothContour(
  pts: readonly { readonly r: number; readonly z: number }[],
): ParametricContourBuildSpec {
  const first = pts[0] ?? { r: 1, z: 0 };
  return {
    start: { x: first.r, y: first.z },
    segments: [
      ...pts.slice(1).map((p) => ({ kind: 'line' as const, to: { x: p.r, y: p.z } })),
      { kind: 'line' as const, to: { x: first.r, y: first.z } },
    ],
  };
}

function emitHelix(
  b: RuggedPlanBuilder,
  name: string,
  geom: Parameters<typeof computeThreadToothProfile>[0],
  origin: V3,
  axis: V3,
  xAxis: V3,
  normal: V3,
  span: number,
): void {
  if (span < Math.max(0.8, geom.pitchMm * 0.7)) return;
  const tooth = computeThreadToothProfile(geom, 'internal');
  b.helixSweepStep({
    body: BODY,
    name,
    op: 'cut',
    contour: toothContour(tooth.profile),
    originMm: origin,
    xAxis,
    normal,
    helix: {
      pitchMm: geom.leadMm,
      heightMm: span,
      radiusMm: tooth.helixRadiusMm,
      centerMm: origin,
      axis,
      leftHand: false,
      starts: 1,
      trimRangeMm: { minAxialMm: 0, maxAxialMm: span, outerRadiusMm: tooth.trimOuterRadiusMm },
    },
  });
}

export function emitThreads(
  b: RuggedPlanBuilder,
  g: TophatGeometry,
  jobs: readonly SideThreadJob[],
): void {
  const th = g.bore.thread;
  if (th && g.bore.threadSpan > 0) {
    emitHelix(
      b,
      'Bore Helical Thread',
      th.geom,
      v3(0, 0, g.bore.threadZStart),
      v3(0, 0, 1),
      v3(1, 0, 0),
      v3(0, -1, 0),
      g.bore.threadSpan,
    );
  }
  if (jobs.length > 0) {
    const geom = sideThreadGeometry(g.dims);
    jobs.forEach((j, i) => {
      emitHelix(
        b,
        `Side Hole ${String(i + 1)} Thread`,
        geom,
        j.origin,
        j.axis,
        j.xAxis,
        j.normal,
        j.span,
      );
    });
  }
}
