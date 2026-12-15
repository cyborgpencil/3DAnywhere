import type {
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
} from '@3da/core';
import {
  appendHookEnd,
  appendHookEndReversed,
  idXf,
  mirrorYXf,
  type HookDims,
  type HookEndSpec,
} from './hookPlan';
import type { PlanMeta, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

function rotatedYPlaneFrame(angleDeg: number, zCenter: number, halfExtrude: number) {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const normal = { x: s, y: 0, z: c };
  return {
    originMm: { x: -normal.x * halfExtrude, y: 0, z: zCenter - normal.z * halfExtrude },
    normal,
    xAxis: { x: c, y: 0, z: -s },
  };
}

function buildEndStubContour(
  end: HookEndSpec,
  halfH: number,
  halfT: number,
  edgeFillet: number,
  overlap: number,
  isEndB: boolean,
): ParametricContourBuildSpec {
  const segs: ParametricContourSegment[] = [];
  const yTip = isEndB ? -halfH : halfH;
  const yBack = r3(yTip + (isEndB ? overlap : -overlap));
  const start: ParametricContourPoint = { x: isEndB ? -halfT : halfT, y: yBack };
  segs.push({ kind: 'line', to: { x: start.x, y: yTip } });
  const exit = isEndB
    ? appendHookEndReversed(segs, { x: halfT, y: halfH }, end, halfH, halfT, edgeFillet, mirrorYXf)
    : appendHookEnd(segs, { x: halfT, y: halfH }, end, halfH, halfT, edgeFillet, idXf);
  const back: ParametricContourPoint = { x: -start.x, y: yBack };
  if (Math.hypot(exit.x - back.x, exit.y - back.y) > 1e-4) segs.push({ kind: 'line', to: back });
  segs.push({ kind: 'line', to: start });
  return { start, segments: segs };
}

function addTwistedShankLoft(
  d: HookDims,
  effB: number,
  delta: number,
  shoulder: number,
  meta: PlanMeta,
  b: RuggedPlanBuilder,
): string {
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const halfW = r3(d.stockWidth / 2);
  const flat = Math.abs(delta) < 0.05;
  const span = Math.max(2, d.centerLength - 2 * shoulder);
  const steps = flat ? 0 : Math.max(3, Math.ceil(Math.abs(delta) / 15));
  const stations: Array<{ y: number; deg: number }> = [{ y: -halfH, deg: effB }];
  if (!flat) {
    stations.push({ y: r3(-halfH + shoulder), deg: effB });
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      stations.push({ y: r3(-halfH + shoulder + span * t), deg: effB + delta * t });
    }
    stations.push({ y: r3(halfH - shoulder), deg: effB + delta });
  }
  stations.push({ y: halfH, deg: effB + delta });

  const profileIds = stations.map((st, idx) => {
    const rad = (st.deg * Math.PI) / 180;
    const planeId = meta.idGen();
    b.planes.push({
      id: planeId,
      name: `Shank Plane ${String(idx)}`,
      offsetMm: 0,
      base: 'XY',
      frame: {
        originMm: { x: 0, y: st.y, z: halfW },
        normal: { x: 0, y: 1, z: 0 },
        xAxis: { x: Math.cos(rad), y: 0, z: -Math.sin(rad) },
      },
    });
    const skId = meta.idGen();
    b.sketches.push({
      id: skId,
      name: `Shank Sec ${String(idx)}`,
      planeId,
      base: 'XY',
      rects: [{ x: -halfT, y: -halfW, w: r3(d.stockThickness), h: r3(d.stockWidth) }],
    });
    return skId;
  });

  const shankId = meta.idGen();
  b.features.push({
    id: shankId,
    name: 'Hook Twisted Shank',
    kind: 'loft',
    op: 'new',
    sketchId: profileIds[0] ?? shankId,
    profileSketchIds: profileIds,
    ruled: true,
    distanceMm: 0,
  });
  return shankId;
}

/** Builds flat-stock hooks whose end planes rotate out of the XY plane around the +Y shank. */
export function buildTwistedFlatHookPlan(
  d: HookDims,
  effA: number,
  effB: number,
  meta: PlanMeta,
  b: RuggedPlanBuilder,
): void {
  const halfH = r3(d.centerLength / 2);
  const halfT = r3(d.stockThickness / 2);
  const halfW = r3(d.stockWidth / 2);
  const shoulder = r3(Math.min(3, halfH * 0.2));
  let delta = (((effA - effB) % 180) + 180) % 180;
  if (delta > 90) delta -= 180;

  const shankId = addTwistedShankLoft(d, effB, delta, shoulder, meta, b);
  const overlap = r3(Math.min(shoulder * 0.6, 2));
  for (const spec of [
    { name: 'End A Loop', isEndB: false, end: d.endA, deg: effA },
    { name: 'End B Loop', isEndB: true, end: d.endB, deg: effB },
  ]) {
    const planeId = meta.idGen();
    b.planes.push({
      id: planeId,
      name: `${spec.name} Plane`,
      offsetMm: 0,
      base: 'XY',
      frame: rotatedYPlaneFrame(spec.deg, halfW, halfW),
    });
    const skId = meta.idGen();
    b.sketches.push({
      id: skId,
      name: `${spec.name} Sketch`,
      planeId,
      base: 'XY',
      rects: [],
      contours: [buildEndStubContour(spec.end, halfH, halfT, d.edgeFillet, overlap, spec.isEndB)],
    });
    b.features.push({
      id: meta.idGen(),
      name: spec.name,
      kind: 'extrude',
      op: 'add',
      sketchId: skId,
      distanceMm: r3(d.stockWidth),
      direction: 'positive',
      targetFeatureId: shankId,
    });
  }
}
