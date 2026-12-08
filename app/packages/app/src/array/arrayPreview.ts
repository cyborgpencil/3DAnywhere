import type { NodeId, SketchEntity, SketchNode, Vec2Mm } from '@3da/core';
import { computeThreePointArc, sampleEllipsePoints } from '@3da/sketch';

const CIRCLE_SEGS = 32;
const ARC_SEGS = 16;

function pointMm(sketch: SketchNode, id: NodeId): Vec2Mm | null {
  const entity = sketch.entities[id];
  return entity?.kind === 'point' ? { x: entity.xMm, y: entity.yMm } : null;
}

function circlePolyline(center: Vec2Mm, radius: number): Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (let i = 0; i <= CIRCLE_SEGS; i += 1) {
    const a = (Math.PI * 2 * i) / CIRCLE_SEGS;
    out.push({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius });
  }
  return out;
}

function arcPolyline(start: Vec2Mm, end: Vec2Mm, mid: Vec2Mm): Vec2Mm[] {
  const geom = computeThreePointArc(start, end, mid);
  if (geom.isCollinear || geom.radiusMm <= 0) return [start, end];
  const startRad = (geom.startAngleDeg * Math.PI) / 180;
  const sweepRad = ((geom.ccw ? geom.sweepDeg : -geom.sweepDeg) * Math.PI) / 180;
  const out: Vec2Mm[] = [];
  for (let i = 0; i <= ARC_SEGS; i += 1) {
    const a = startRad + (sweepRad * i) / ARC_SEGS;
    out.push({
      x: geom.centerMm.x + Math.cos(a) * geom.radiusMm,
      y: geom.centerMm.y + Math.sin(a) * geom.radiusMm,
    });
  }
  return out;
}

/** Outline of one sketch entity in sketch millimetres (null for nodes and unresolved ones). */
export function entityOutlineMm(sketch: SketchNode, entity: SketchEntity): Vec2Mm[] | null {
  switch (entity.kind) {
    case 'line': {
      const a = pointMm(sketch, entity.startPointId);
      const b = pointMm(sketch, entity.endPointId);
      return a && b ? [a, b] : null;
    }
    case 'circle': {
      const c = pointMm(sketch, entity.centerPointId);
      return c ? circlePolyline(c, entity.diameterMm / 2) : null;
    }
    case 'arc': {
      const a = pointMm(sketch, entity.startPointId);
      const b = pointMm(sketch, entity.endPointId);
      const m = pointMm(sketch, entity.midPointId);
      return a && b && m ? arcPolyline(a, b, m) : null;
    }
    case 'ellipse': {
      const c = pointMm(sketch, entity.centerPointId);
      if (!c) return null;
      const pts = sampleEllipsePoints(
        c,
        entity.majorRadiusMm,
        entity.minorRadiusMm,
        entity.angleDeg,
        48,
      );
      return pts.length >= 2 ? [...pts, pts[0] as Vec2Mm] : null;
    }
    case 'spline': {
      const pts = entity.controlPointIds
        .map((id) => pointMm(sketch, id))
        .filter((p): p is Vec2Mm => p !== null);
      return pts.length >= 2 ? pts : null;
    }
    default:
      return null;
  }
}

/** Ghost outlines for every copy: each selected shape translated by each offset. */
export function buildArrayPreviewPolylines(
  sketch: SketchNode | null,
  entityIds: readonly NodeId[],
  offsets: readonly Vec2Mm[],
): Vec2Mm[][] {
  if (!sketch) return [];
  const outlines: Vec2Mm[][] = [];
  for (const id of entityIds) {
    const entity = sketch.entities[id];
    const outline = entity ? entityOutlineMm(sketch, entity) : null;
    if (outline) outlines.push(outline);
  }
  const out: Vec2Mm[][] = [];
  for (const offset of offsets) {
    for (const outline of outlines) {
      out.push(outline.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })));
    }
  }
  return out;
}
