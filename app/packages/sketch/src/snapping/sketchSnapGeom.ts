import type { NodeId, SketchEntity, SketchNode, SketchPointEntity, Vec2Mm } from '@3da/core';
import { computeThreePointArc, type ThreePointArcGeometry } from '../geometry/arcMath';

export type ResolvedLine = {
  readonly id: NodeId;
  readonly start: Vec2Mm;
  readonly end: Vec2Mm;
};

export type ResolvedCircle = {
  readonly id: NodeId;
  readonly center: Vec2Mm;
  readonly radius: number;
};

export type ResolvedArc = {
  readonly id: NodeId;
  readonly start: Vec2Mm;
  readonly end: Vec2Mm;
  readonly mid: Vec2Mm;
  readonly geom: ThreePointArcGeometry;
};

export type ResolvedEllipse = {
  readonly id: NodeId;
  readonly center: Vec2Mm;
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly angleDeg: number;
};

export type SketchSnapGeom = {
  readonly points: readonly SketchPointEntity[];
  readonly lines: readonly ResolvedLine[];
  readonly circles: readonly ResolvedCircle[];
  readonly arcs: readonly ResolvedArc[];
  readonly ellipses: readonly ResolvedEllipse[];
};

export function getSnapPointPos(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  id: NodeId,
): Vec2Mm | null {
  const ent = entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

/** Extracts un-excluded sketch geometry primitives ready for snap candidate collection. */
export function collectSketchGeom(
  sketch: SketchNode | null,
  excluded: ReadonlySet<NodeId>,
): SketchSnapGeom {
  if (!sketch) {
    return { points: [], lines: [], circles: [], arcs: [], ellipses: [] };
  }
  const points: SketchPointEntity[] = [];
  const lines: ResolvedLine[] = [];
  const circles: ResolvedCircle[] = [];
  const arcs: ResolvedArc[] = [];
  const ellipses: ResolvedEllipse[] = [];

  for (const entity of Object.values(sketch.entities)) {
    if (excluded.has(entity.id)) continue;
    if (entity.kind === 'point') {
      points.push(entity);
    } else if (entity.kind === 'line') {
      if (excluded.has(entity.startPointId) || excluded.has(entity.endPointId)) continue;
      const start = getSnapPointPos(sketch.entities, entity.startPointId);
      const end = getSnapPointPos(sketch.entities, entity.endPointId);
      if (start && end) lines.push({ id: entity.id, start, end });
    } else if (entity.kind === 'circle') {
      const center = getSnapPointPos(sketch.entities, entity.centerPointId);
      if (center && entity.diameterMm > 0) {
        circles.push({ id: entity.id, center, radius: entity.diameterMm / 2 });
      }
    } else if (entity.kind === 'arc') {
      const start = getSnapPointPos(sketch.entities, entity.startPointId);
      const end = getSnapPointPos(sketch.entities, entity.endPointId);
      const mid = getSnapPointPos(sketch.entities, entity.midPointId);
      if (start && end && mid) {
        const geom = computeThreePointArc(start, end, mid);
        if (!geom.isCollinear) arcs.push({ id: entity.id, start, end, mid, geom });
      }
    } else if (entity.kind === 'ellipse') {
      const center = getSnapPointPos(sketch.entities, entity.centerPointId);
      if (center && entity.majorRadiusMm > 0 && entity.minorRadiusMm > 0) {
        ellipses.push({
          id: entity.id,
          center,
          majorRadiusMm: entity.majorRadiusMm,
          minorRadiusMm: entity.minorRadiusMm,
          angleDeg: entity.angleDeg,
        });
      }
    }
  }
  return { points, lines, circles, arcs, ellipses };
}
