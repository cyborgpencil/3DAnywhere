import {
  assembleWire,
  makeBSplineApproximation,
  makeLine,
  makeThreePointArc,
  type Edge,
  type Wire,
} from 'replicad';
import type { Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { KernelCurve3D, KernelSegment3D } from '../protocol/types';

function dist3(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function asPt(p: Vec3Mm): [number, number, number] {
  return [p.x, p.y, p.z];
}

function edgeFromSegment3D(seg: KernelSegment3D): Edge | null {
  if (seg.kind === 'line') {
    if (dist3(seg.startMm, seg.endMm) <= 1e-6) return null;
    return makeLine(asPt(seg.startMm), asPt(seg.endMm));
  }
  if (seg.kind === 'arc3') {
    if (dist3(seg.startMm, seg.endMm) <= 1e-6) return null;
    const ux = seg.midMm.x - seg.startMm.x;
    const uy = seg.midMm.y - seg.startMm.y;
    const uz = seg.midMm.z - seg.startMm.z;
    const vx = seg.endMm.x - seg.startMm.x;
    const vy = seg.endMm.y - seg.startMm.y;
    const vz = seg.endMm.z - seg.startMm.z;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz <= 1e-8) {
      return makeLine(asPt(seg.startMm), asPt(seg.endMm));
    }
    // Replicad makeThreePointArc delegates to GC_MakeArcOfCircle(p1=start, p2=midOnArc, p3=end).
    return makeThreePointArc(asPt(seg.startMm), asPt(seg.midMm), asPt(seg.endMm));
  }
  const unique: Vec3Mm[] = [];
  for (const pt of seg.pointsMm) {
    const prev = unique[unique.length - 1];
    if (!prev || dist3(prev, pt) > 1e-5) unique.push(pt);
  }
  if (unique.length < 2) return null;
  const u0 = unique[0];
  const u1 = unique[1];
  if (unique.length === 2 && u0 && u1) return makeLine(asPt(u0), asPt(u1));
  return makeBSplineApproximation(unique.map(asPt), { tolerance: 0.01 });
}

/** Builds an OCCT Wire from a 3D sketch chain of lines, 3-point arcs, and splines. */
export function wireFromCurve3D(curve: KernelCurve3D, featureId?: string): Wire {
  const edges: Edge[] = [];
  try {
    for (const seg of curve.segments) {
      const edge = edgeFromSegment3D(seg);
      if (edge) edges.push(edge);
    }
    if (edges.length === 0) {
      throw new KernelError('invalid-input', '3D curve path has no valid segments.', featureId);
    }
    return assembleWire(edges);
  } finally {
    for (const edge of edges) edge.delete();
  }
}
