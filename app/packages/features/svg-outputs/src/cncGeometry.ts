import {
  getSketchLayers,
  resolveEntityLayer,
  type NodeId,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  computeProfileBoundsMm,
  computeThreePointArc,
  isPointInPolygonMm,
  type ClosedProfile,
  type OpenChainPathMm,
} from '@3da/sketch';
import { flattenArcMm, flattenSplineControlPoints } from './splineFlatten';
import type { CncStockBounds, CncTabSpan } from './types';

export const CNC_FLATTEN_TOLERANCE_MM = 0.01;

/** Computes signed polygon area in mm² (positive = CCW in Y-up, negative = CW). */
export function signedAreaMm2(loop: readonly Vec2Mm[]): number {
  let area = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (a && b) area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/** Orients a closed polygon loop to CCW (`wantCcw = true`) or CW (`wantCcw = false`). */
export function orientLoop(loop: readonly Vec2Mm[], wantCcw: boolean): readonly Vec2Mm[] {
  const area = signedAreaMm2(loop);
  if ((wantCcw && area < 0) || (!wantCcw && area > 0)) {
    return [...loop].reverse();
  }
  return loop;
}

/** Returns descending pass Z heights (mm, negative below stock top) ending exactly at `-depthMm`. */
export function computeDepthPasses(depthMm: number, stepDownMm: number): readonly number[] {
  const passes: number[] = [];
  const step = Math.max(0.01, stepDownMm);
  const target = Math.max(0.01, depthMm);
  let cur = 0;
  while (cur + step < target - 1e-6) {
    cur = Math.round((cur + step) * 1000) / 1000;
    passes.push(-cur);
  }
  const last = -(Math.round(target * 1000) / 1000);
  if (passes.length === 0 || Math.abs((passes[passes.length - 1] ?? 0) - last) > 1e-6) {
    passes.push(last);
  }
  return passes;
}

export function resolveProfileLayer(sketch: SketchNode, profile: ClosedProfile): SketchLayer {
  for (const id of profile.entityIds) {
    const ent = sketch.entities[id];
    if (ent) return resolveEntityLayer(sketch, ent);
  }
  const first = getSketchLayers(sketch)[0];
  if (!first) throw new Error('Sketch has no layers');
  return first;
}

function resolveOpenChainLayer(sketch: SketchNode, chain: OpenChainPathMm): SketchLayer {
  for (const id of chain.entityIds ?? []) {
    const ent = sketch.entities[id];
    if (ent) return resolveEntityLayer(sketch, ent);
  }
  const first = getSketchLayers(sketch)[0];
  if (!first) throw new Error('Sketch has no layers');
  return first;
}

function flattenOpenChainPoints(chain: OpenChainPathMm): readonly Vec2Mm[] {
  const pts: Vec2Mm[] = [chain.startMm];
  let cursor = chain.startMm;
  for (const seg of chain.segmentsMm) {
    if (seg.kind === 'line') {
      pts.push(seg.endMm);
      cursor = seg.endMm;
    } else if (seg.kind === 'arc') {
      const geom = computeThreePointArc(cursor, seg.endMm, seg.midMm);
      if (geom.isCollinear || geom.radiusMm <= 1e-6) {
        pts.push(seg.endMm);
      } else {
        const arcPts = flattenArcMm(
          cursor,
          geom.centerMm,
          geom.radiusMm,
          seg.endMm,
          geom.ccw,
          CNC_FLATTEN_TOLERANCE_MM,
        );
        pts.push(...arcPts.slice(1));
      }
      cursor = seg.endMm;
    }
  }
  return pts;
}

export function collectLayerOpenPaths(
  sketch: SketchNode,
  layerId: NodeId,
  chains: readonly OpenChainPathMm[],
  closedEntityIds: ReadonlySet<NodeId>,
): readonly (readonly Vec2Mm[])[] {
  const out: (readonly Vec2Mm[])[] = [];
  const coveredSplines = new Set<NodeId>();
  for (const chain of chains) {
    if (resolveOpenChainLayer(sketch, chain).id !== layerId) continue;
    const pts = flattenOpenChainPoints(chain);
    if (pts.length >= 2) out.push(pts);
    for (const id of chain.entityIds ?? []) coveredSplines.add(id);
  }
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'spline' || ent.construction || ent.reference) continue;
    if (closedEntityIds.has(ent.id) || coveredSplines.has(ent.id)) continue;
    if (resolveEntityLayer(sketch, ent).id !== layerId) continue;
    const controls: Vec2Mm[] = [];
    for (const ptId of ent.controlPointIds) {
      const pt = sketch.entities[ptId];
      if (pt?.kind === 'point') controls.push({ x: pt.xMm, y: pt.yMm });
    }
    const pts = flattenSplineControlPoints(controls, CNC_FLATTEN_TOLERANCE_MM);
    if (pts.length >= 2) out.push(pts);
  }
  return out;
}

export function computeSketchStockBounds(
  sketch: SketchNode,
  profiles: readonly ClosedProfile[],
  chains: readonly OpenChainPathMm[],
  stockZMm: number,
  marginMm: number,
): CncStockBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (pt: Vec2Mm): void => {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  };
  for (const profile of profiles) {
    const b = computeProfileBoundsMm(
      { startMm: profile.startMm, segmentsMm: profile.segmentsMm ?? [] },
      profile.polygonMm,
    );
    expand({ x: b.minX, y: b.minY });
    expand({ x: b.maxX, y: b.maxY });
  }
  for (const chain of chains) {
    for (const pt of flattenOpenChainPoints(chain)) expand(pt);
  }
  for (const ent of Object.values(sketch.entities)) {
    if (ent.construction || ent.reference || ent.kind !== 'spline') continue;
    for (const ptId of ent.controlPointIds) {
      const pt = sketch.entities[ptId];
      if (pt?.kind === 'point') expand({ x: pt.xMm, y: pt.yMm });
    }
  }
  if (!Number.isFinite(minX)) return null;
  const sMinX = minX - marginMm;
  const sMinY = minY - marginMm;
  const sMaxX = maxX + marginMm;
  const sMaxY = maxY + marginMm;
  return {
    minX: sMinX,
    minY: sMinY,
    maxX: sMaxX,
    maxY: sMaxY,
    widthMm: sMaxX - sMinX,
    heightMm: sMaxY - sMinY,
    thicknessMm: stockZMm,
  };
}

export function loopNestingDepths(profiles: readonly ClosedProfile[]): readonly number[] {
  return profiles.map((inner, idx) => {
    let depth = 0;
    for (let j = 0; j < profiles.length; j += 1) {
      if (idx === j) continue;
      const outer = profiles[j];
      if (
        outer &&
        outer.areaMm2 > inner.areaMm2 + 1e-6 &&
        inner.polygonMm.every((pt) => isPointInPolygonMm(pt, outer.polygonMm))
      ) {
        depth += 1;
      }
    }
    return depth;
  });
}

function pointAtPerimeterDist(loop: readonly Vec2Mm[], targetDist: number): Vec2Mm {
  const first = loop[0];
  if (!first) return { x: 0, y: 0 };
  let acc = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + len >= targetDist && len > 1e-9) {
      const t = Math.max(0, Math.min(1, (targetDist - acc) / len));
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += len;
  }
  return first;
}

/** Places `tabCount` evenly spaced tab spans starting half a spacing from `loop[0]`. */
export function buildCncTabs(
  loop: readonly Vec2Mm[],
  tabCount: number,
  tabWidthMm: number,
  toolDiameterMm: number,
): readonly CncTabSpan[] {
  if (loop.length < 3 || tabCount <= 0) return [];
  let perimeter = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (a && b) perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  if (perimeter <= 1e-4) return [];
  const spacing = perimeter / tabCount;
  const span = tabWidthMm + toolDiameterMm;
  const halfSpan = Math.min(span * 0.5, spacing * 0.45);
  const tabs: CncTabSpan[] = [];
  for (let i = 0; i < tabCount; i += 1) {
    const centerDist = (i + 0.5) * spacing;
    tabs.push({
      startDistMm: centerDist - halfSpan,
      endDistMm: centerDist + halfSpan,
      centerMm: pointAtPerimeterDist(loop, centerDist),
    });
  }
  return tabs;
}
