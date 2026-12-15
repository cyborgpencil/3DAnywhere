import type {
  DisplayUnit,
  NodeId,
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
  ParametricPlaneFrameSpec,
  ParametricSketchBuildSpec,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import {
  circlePt,
  pushArcRange,
  pushLine,
  resolveEndKinematics,
  type HookDims,
  type ResolvedEndKinematics,
} from './hookPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

type PointTransform = (pt: ParametricContourPoint) => ParametricContourPoint;

const idXf: PointTransform = (p) => ({ x: r3(p.x), y: r3(p.y) });
const rot180Xf: PointTransform = (p) => ({ x: r3(-p.x), y: r3(-p.y) });
const HEMISPHERE_STEPS = [
  { t: -0.25, u: -0.35 },
  { t: 0, u: 0.11 },
  { t: 0.35, u: 0.37 },
  { t: 0.68, u: 0.69 },
  { t: 0.9, u: 0.9 },
  { t: 0.985, u: 0.985 },
] as const;

/** Computes the XY centerline endpoints and tip tangent kinematics for one hook end. */
function resolveCenterlineEnd(k: ResolvedEndKinematics, halfT: number, xf: PointTransform) {
  const rMid = k.rIn + halfT;
  const spineJoin = xf({ x: 0, y: k.cy });
  const arcEnd = xf(circlePt(k.c2x, k.cy, rMid, k.alphaRad));
  const rawTip = {
    x: k.c2x + rMid * k.nxOut + k.ux * k.tipLen,
    y: k.cy + rMid * k.nyOut + k.uy * k.tipLen,
  };
  return { rMid, spineJoin, arcEnd, tipPt: xf(rawTip) };
}

/** Builds an open XY centerline contour walking from End B tip through shank to End A tip. */
export function buildHookSpineContour(d: HookDims): ParametricContourBuildSpec {
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const kA = resolveEndKinematics(d.endA, halfH, halfT);
  const kB = resolveEndKinematics(d.endB, halfH, halfT);
  const endA = resolveCenterlineEnd(kA, halfT, idXf);
  const endB = resolveCenterlineEnd(kB, halfT, rot180Xf);
  const segs: ParametricContourSegment[] = [];

  let head = endB.tipPt;
  head = pushLine(segs, head, endB.arcEnd, idXf);
  if (kB.flatBridge > 1e-4) {
    const preBridge = rot180Xf({ x: kB.c1x, y: kB.cy + endB.rMid });
    head = pushArcRange(segs, head, kB.c2x, kB.cy, endB.rMid, kB.alphaRad, Math.PI / 2, rot180Xf);
    head = pushLine(segs, head, preBridge, idXf);
    head = pushArcRange(segs, head, kB.c1x, kB.cy, endB.rMid, Math.PI / 2, 0, rot180Xf);
  } else {
    head = pushArcRange(segs, head, kB.c1x, kB.cy, endB.rMid, kB.alphaRad, 0, rot180Xf);
  }
  head = pushLine(segs, head, endB.spineJoin, idXf);
  head = pushLine(segs, head, endA.spineJoin, idXf);

  if (kA.flatBridge > 1e-4) {
    head = pushArcRange(segs, head, kA.c1x, kA.cy, endA.rMid, 0, Math.PI / 2, idXf);
    head = pushLine(segs, head, { x: kA.c2x, y: kA.cy + endA.rMid }, idXf);
    head = pushArcRange(segs, head, kA.c2x, kA.cy, endA.rMid, Math.PI / 2, kA.alphaRad, idXf);
  } else {
    head = pushArcRange(segs, head, kA.c1x, kA.cy, endA.rMid, 0, kA.alphaRad, idXf);
  }
  pushLine(segs, head, endA.tipPt, idXf);
  return { start: endB.tipPt, segments: segs, open: true };
}

function makeWireNormalFrame(
  pt: ParametricContourPoint,
  z: number,
  nx: number,
  ny: number,
): ParametricPlaneFrameSpec {
  const len = Math.hypot(nx, ny) || 1;
  const ux = nx / len;
  const uy = ny / len;
  return {
    originMm: { x: pt.x, y: pt.y, z },
    normal: { x: ux, y: uy, z: 0 },
    xAxis: { x: -uy, y: ux, z: 0 },
  };
}

function addFreePlane(
  b: RuggedPlanBuilder,
  idGen: () => NodeId,
  name: string,
  frame: ParametricPlaneFrameSpec,
): NodeId {
  const id = idGen();
  b.planes.push({ id, name, offsetMm: 0, base: 'XY', frame });
  return id;
}

function addCircleSketch(
  b: RuggedPlanBuilder,
  idGen: () => NodeId,
  name: string,
  planeId: NodeId,
  diameter: number,
): NodeId {
  const id = idGen();
  const sketch: ParametricSketchBuildSpec = {
    id,
    name,
    planeId,
    base: 'XY',
    rects: [],
    roundedRects: [],
    chamferedRects: [],
    circles: [{ x: 0, y: 0, d: r3(diameter) }],
    polygons: [],
  };
  b.sketches.push(sketch);
  return id;
}

function addHemisphereCap(
  b: RuggedPlanBuilder,
  idGen: () => NodeId,
  label: string,
  tipPt: ParametricContourPoint,
  outX: number,
  outY: number,
  rWire: number,
  targetFeatureId: NodeId,
): void {
  const profileSketchIds: NodeId[] = [];
  for (let i = 0; i < HEMISPHERE_STEPS.length; i += 1) {
    const step = HEMISPHERE_STEPS[i];
    if (!step) continue;
    const dist = step.t * rWire;
    const radiusScale = Math.sqrt(Math.max(0.01, 1 - step.u * step.u));
    const diameter = Math.max(0.3, 2 * rWire * radiusScale);
    const frame = makeWireNormalFrame(
      { x: tipPt.x + outX * dist, y: tipPt.y + outY * dist },
      rWire,
      outX,
      outY,
    );
    const planeId = addFreePlane(b, idGen, `${label} Cap Plane ${String(i)}`, frame);
    profileSketchIds.push(
      addCircleSketch(b, idGen, `${label} Cap Profile ${String(i)}`, planeId, diameter),
    );
  }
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

/** Builds a round-wire swept parametric hook plan sitting flat at Z = 0. */
export function buildRoundHookPlan(
  d: HookDims,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const halfH = r3(d.centerLength / 2);
  const rWire = r3(d.stockThickness / 2);
  const kA = resolveEndKinematics(d.endA, halfH, rWire);
  const kB = resolveEndKinematics(d.endB, halfH, rWire);
  const endA = resolveCenterlineEnd(kA, rWire, idXf);
  const endB = resolveCenterlineEnd(kB, rWire, rot180Xf);
  const spineContour = buildHookSpineContour(d);

  const b = new RuggedPlanBuilder(meta.idGen);
  const pathPlaneId = b.plane('XY', rWire, 'Wire Centerline Plane');
  const pathSketchId = meta.idGen();
  b.sketches.push({
    id: pathSketchId,
    name: 'Hook Wire Path Sketch',
    planeId: pathPlaneId,
    base: 'XY',
    rects: [],
    roundedRects: [],
    chamferedRects: [],
    contours: [spineContour],
    circles: [],
    polygons: [],
  });

  const profPlaneId = addFreePlane(
    b,
    meta.idGen,
    'Wire Profile Plane',
    makeWireNormalFrame(endB.tipPt, rWire, kB.ux, kB.uy),
  );
  const profSketchId = addCircleSketch(
    b,
    meta.idGen,
    'Wire Profile Sketch',
    profPlaneId,
    d.stockThickness,
  );

  const sweepFeatureId = meta.idGen();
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
    addHemisphereCap(b, meta.idGen, 'End A', endA.tipPt, kA.ux, kA.uy, rWire, sweepFeatureId);
  }
  if (d.endB.tipStyle === 'round') {
    addHemisphereCap(b, meta.idGen, 'End B', endB.tipPt, -kB.ux, -kB.uy, rWire, sweepFeatureId);
  }

  const f = (mm: number) => formatParamLength(mm, displayUnit, 3, 3);
  const suffix = d.endB.sweepDeg <= 105 ? 'J-style' : 'S-style';
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `1 body (round wire ${suffix} hook): ${f(d.stockThickness)} dia wire, spine ${f(d.centerLength)}`,
      `End A ${f(d.endA.radius)} / ${String(d.endA.sweepDeg)} deg · End B ${f(d.endB.radius)} / ${String(d.endB.sweepDeg)} deg`,
    ],
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
