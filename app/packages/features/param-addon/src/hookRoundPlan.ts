import type {
  DisplayUnit,
  NodeId,
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
  ParametricPlaneFrameSpec,
  Vec3Mm,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import {
  buildHookPlanResult,
  circlePt,
  effectiveEndAngleDeg,
  pushArcRange,
  pushLine,
  resolveEndKinematics,
  type HookDims,
  type HookEndSpec,
  type PointTransform,
  type ResolvedEndKinematics,
} from './hookPlan';
import {
  pushSquareRectBend,
  resolveSquareRectWireKinematics,
  type SquareRectWireKinematics,
} from './hookRectEnd';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const HEMISPHERE_STEPS = [
  { t: -0.25, u: -0.35 },
  { t: 0, u: 0.11 },
  { t: 0.35, u: 0.37 },
  { t: 0.68, u: 0.69 },
  { t: 0.9, u: 0.9 },
  { t: 0.985, u: 0.985 },
] as const;

function makeEndXf(angleDeg: number, flipY: boolean, zCenter?: number): PointTransform {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return (pt) => {
    const py = flipY ? -pt.y : pt.y;
    const x = r3(pt.x * c);
    const y = r3(py);
    if (zCenter === undefined) return { x, y };
    return { x, y, z: r3(zCenter - pt.x * s) };
  };
}

function rotateDirAroundY(du: number, dv: number, angleDeg: number, flipY: boolean): Vec3Mm {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: du * c, y: flipY ? -dv : dv, z: -du * s };
}

type CenterlineEnd = {
  readonly spineJoin: ParametricContourPoint;
  readonly tipPt: ParametricContourPoint;
  readonly ux: number;
  readonly uy: number;
  readonly round?: { readonly k: ResolvedEndKinematics; readonly rMid: number };
  readonly rect?: SquareRectWireKinematics;
};

function resolveCenterlineEnd(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  xf: PointTransform,
): CenterlineEnd {
  if (end.shape !== 'round') {
    const wk = resolveSquareRectWireKinematics(end, halfH, halfT);
    return {
      spineJoin: xf(wk.spineJoin),
      tipPt: xf(wk.tipPt),
      ux: wk.ux,
      uy: wk.uy,
      rect: wk,
    };
  }
  const k = resolveEndKinematics(end, halfH, halfT);
  const rMid = k.rIn + halfT;
  const spineJoin = xf({ x: 0, y: k.cy });
  const rawTip = {
    x: k.c2x + rMid * k.nxOut + k.ux * k.tipLen,
    y: k.cy + rMid * k.nyOut + k.uy * k.tipLen,
  };
  return { spineJoin, tipPt: xf(rawTip), ux: k.ux, uy: k.uy, round: { k, rMid } };
}

function pushRoundBend(
  segs: ParametricContourSegment[],
  startHead: ParametricContourPoint,
  end: CenterlineEnd,
  xf: PointTransform,
  reverse: boolean,
): ParametricContourPoint {
  if (end.rect) {
    return pushSquareRectBend(segs, startHead, end.rect, xf, reverse);
  }
  const round = end.round;
  if (!round) return startHead;
  const { k, rMid } = round;
  let head = startHead;
  if (reverse) {
    head = pushLine(segs, head, xf(circlePt(k.c2x, k.cy, rMid, k.alphaRad)), idPt);
    if (k.flatBridge > 1e-4) {
      head = pushArcRange(segs, head, k.c2x, k.cy, rMid, k.alphaRad, Math.PI / 2, xf);
      head = pushLine(segs, head, { x: k.c1x, y: k.cy + rMid }, xf);
      return pushArcRange(segs, head, k.c1x, k.cy, rMid, Math.PI / 2, 0, xf);
    }
    return pushArcRange(segs, head, k.c1x, k.cy, rMid, k.alphaRad, 0, xf);
  }
  if (k.flatBridge > 1e-4) {
    head = pushArcRange(segs, head, k.c1x, k.cy, rMid, 0, Math.PI / 2, xf);
    head = pushLine(segs, head, { x: k.c2x, y: k.cy + rMid }, xf);
    return pushArcRange(segs, head, k.c2x, k.cy, rMid, Math.PI / 2, k.alphaRad, xf);
  }
  return pushArcRange(segs, head, k.c1x, k.cy, rMid, 0, k.alphaRad, xf);
}

const idPt: PointTransform = (p) => p;

/** Builds an open 2D or 3D centerline contour walking from End B tip through shank to End A tip. */
export function buildHookSpineContour(d: HookDims): ParametricContourBuildSpec {
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const effA = effectiveEndAngleDeg(d.endA);
  const effB = effectiveEndAngleDeg(d.endB);
  const coplanar = effA % 180 === 0 && effB % 180 === 0;
  const zCenter = coplanar ? undefined : halfT;
  const xfA = makeEndXf(effA, false, zCenter);
  const xfB = makeEndXf(effB, true, zCenter);
  const endA = resolveCenterlineEnd(d.endA, halfH, halfT, xfA);
  const endB = resolveCenterlineEnd(d.endB, halfH, halfT, xfB);
  const segs: ParametricContourSegment[] = [];

  let head = pushRoundBend(segs, endB.tipPt, endB, xfB, true);
  head = pushLine(segs, head, endB.spineJoin, idPt);
  head = pushLine(segs, head, endA.spineJoin, idPt);
  head = pushRoundBend(segs, head, endA, xfA, false);
  pushLine(segs, head, endA.tipPt, idPt);
  return { start: endB.tipPt, segments: segs, open: true };
}

function makeWireNormalFrame3D(originMm: Vec3Mm, rawNormal: Vec3Mm): ParametricPlaneFrameSpec {
  const len = Math.hypot(rawNormal.x, rawNormal.y, rawNormal.z) || 1;
  const normal = { x: rawNormal.x / len, y: rawNormal.y / len, z: rawNormal.z / len };
  const ref = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const rx = ref.y * normal.z - ref.z * normal.y;
  const ry = ref.z * normal.x - ref.x * normal.z;
  const rz = ref.x * normal.y - ref.y * normal.x;
  const xLen = Math.hypot(rx, ry, rz) || 1;
  return {
    originMm,
    normal,
    xAxis: { x: rx / xLen, y: ry / xLen, z: rz / xLen },
  };
}

function addCircleOnFrame(
  b: RuggedPlanBuilder,
  idGen: () => NodeId,
  name: string,
  frame: ParametricPlaneFrameSpec,
  diameter: number,
): NodeId {
  const planeId = idGen();
  b.planes.push({ id: planeId, name: `${name} Plane`, offsetMm: 0, base: 'XY', frame });
  const id = idGen();
  b.sketches.push({
    id,
    name: `${name} Sketch`,
    planeId,
    base: 'XY',
    rects: [],
    circles: [{ x: 0, y: 0, d: r3(diameter) }],
  });
  return id;
}

function addHemisphereCap(
  b: RuggedPlanBuilder,
  idGen: () => NodeId,
  label: string,
  tipPt: ParametricContourPoint,
  fallbackZ: number,
  outDir: Vec3Mm,
  rWire: number,
  targetFeatureId: NodeId,
): void {
  const len = Math.hypot(outDir.x, outDir.y, outDir.z) || 1;
  const dx = outDir.x / len;
  const dy = outDir.y / len;
  const dz = outDir.z / len;
  const baseZ = tipPt.z ?? fallbackZ;
  const profileSketchIds = HEMISPHERE_STEPS.map((step, i) => {
    const dist = step.t * rWire;
    const dia = Math.max(0.3, 2 * rWire * Math.sqrt(Math.max(0.01, 1 - step.u * step.u)));
    const frame = makeWireNormalFrame3D(
      { x: tipPt.x + dx * dist, y: tipPt.y + dy * dist, z: baseZ + dz * dist },
      { x: dx, y: dy, z: dz },
    );
    return addCircleOnFrame(b, idGen, `${label} Cap ${String(i)}`, frame, dia);
  });
  const firstSketchId = profileSketchIds[0];
  if (!firstSketchId) return;
  b.features.push({
    id: idGen(),
    name: `${label} Round Cap`,
    kind: 'loft',
    op: 'add',
    sketchId: firstSketchId,
    profileSketchIds,
    ruled: true,
    distanceMm: 0,
    targetFeatureId,
  });
}

function addRoundHookSweep(
  b: RuggedPlanBuilder,
  d: HookDims,
  idGen: PlanMeta['idGen'],
  pathSketchId: NodeId,
  rWire: number,
  endA: CenterlineEnd,
  endB: CenterlineEnd,
  effA: number,
  effB: number,
): void {
  const endBOut = rotateDirAroundY(endB.ux, endB.uy, effB, true);
  const profSketchId = addCircleOnFrame(
    b,
    idGen,
    'Wire Profile',
    makeWireNormalFrame3D(
      { x: endB.tipPt.x, y: endB.tipPt.y, z: endB.tipPt.z ?? rWire },
      { x: -endBOut.x, y: -endBOut.y, z: -endBOut.z },
    ),
    d.stockThickness,
  );
  const sweepFeatureId = idGen();
  b.features.push({
    id: sweepFeatureId,
    name: 'Hook Wire Sweep',
    kind: 'sweep',
    op: 'new',
    sketchId: profSketchId,
    pathSketchId,
    distanceMm: 0,
  });
  if (d.endA.tipStyle === 'round') {
    const endAOut = rotateDirAroundY(endA.ux, endA.uy, effA, false);
    addHemisphereCap(b, idGen, 'End A', endA.tipPt, rWire, endAOut, rWire, sweepFeatureId);
  }
  if (d.endB.tipStyle === 'round') {
    addHemisphereCap(b, idGen, 'End B', endB.tipPt, rWire, endBOut, rWire, sweepFeatureId);
  }
}

/** Builds a round-wire swept parametric hook plan (2D XY when coplanar, 3D curve when twisted). */
export function buildRoundHookPlan(
  d: HookDims,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const halfH = r3(d.centerLength / 2);
  const rWire = r3(d.stockThickness / 2);
  const effA = effectiveEndAngleDeg(d.endA);
  const effB = effectiveEndAngleDeg(d.endB);
  const coplanar = effA % 180 === 0 && effB % 180 === 0;
  const zCenter = coplanar ? undefined : rWire;
  const endA = resolveCenterlineEnd(d.endA, halfH, rWire, makeEndXf(effA, false, zCenter));
  const endB = resolveCenterlineEnd(d.endB, halfH, rWire, makeEndXf(effB, true, zCenter));

  const b = new RuggedPlanBuilder(meta.idGen);
  const pathPlaneId = b.plane('XY', coplanar ? rWire : 0, 'Wire Centerline Plane');
  const pathSketchId = meta.idGen();
  b.sketches.push({
    id: pathSketchId,
    name: 'Hook Wire Path Sketch',
    planeId: pathPlaneId,
    base: 'XY',
    ...(coplanar ? {} : { space: '3d' as const }),
    rects: [],
    contours: [buildHookSpineContour(d)],
  });
  addRoundHookSweep(b, d, meta.idGen, pathSketchId, rWire, endA, endB, effA, effB);

  return buildHookPlanResult(d, meta, b, displayUnit);
}
