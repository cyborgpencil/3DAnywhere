import {
  updateSketchCircleCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  type Command,
  type NodeId,
  type SketchDimension,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { computeThreePointArc } from '../geometry/arcMath';
import { pointToLineDistanceMm } from '../geometry/picking';
import { computeLineMetrics, distanceMm, roundCoordMm } from '../geometry/primitives';
import type { SketchSolveResult } from './types';

const EPS_MM = 1e-4;

function resolvePoint(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  id: NodeId,
  positions?: Readonly<Record<NodeId, Vec2Mm>>,
): Vec2Mm | null {
  const override = positions?.[id];
  if (override) {
    return override;
  }
  const ent = entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

function measureLineAngleBetween(a1: Vec2Mm, a2: Vec2Mm, b1: Vec2Mm, b2: Vec2Mm): number {
  const m1 = computeLineMetrics(a1, a2).angleDeg;
  const m2 = computeLineMetrics(b1, b2).angleDeg;
  let diff = Math.abs(m2 - m1) % 180;
  if (diff > 180) {
    diff = 360 - diff;
  }
  return roundCoordMm(diff);
}

function measureArcOrAngle(
  sketch: SketchNode,
  kind: 'radius' | 'angle',
  e0: SketchEntity,
  e1: SketchEntity | undefined,
  positions?: Readonly<Record<NodeId, Vec2Mm>>,
  circleDiameters?: Readonly<Record<NodeId, number>>,
): number | null {
  if (kind === 'radius') {
    if (e0.kind === 'circle') {
      return roundCoordMm((circleDiameters?.[e0.id] ?? e0.diameterMm) / 2);
    }
    if (e0.kind === 'arc') {
      const s = resolvePoint(sketch.entities, e0.startPointId, positions);
      const e = resolvePoint(sketch.entities, e0.endPointId, positions);
      const m = resolvePoint(sketch.entities, e0.midPointId, positions);
      if (!s || !e || !m) return null;
      const g = computeThreePointArc(s, e, m);
      return g.isCollinear ? null : roundCoordMm(g.radiusMm);
    }
    return null;
  }
  if (e0.kind === 'arc') {
    const s = resolvePoint(sketch.entities, e0.startPointId, positions);
    const e = resolvePoint(sketch.entities, e0.endPointId, positions);
    const m = resolvePoint(sketch.entities, e0.midPointId, positions);
    if (!s || !e || !m) return null;
    const g = computeThreePointArc(s, e, m);
    return g.isCollinear ? null : roundCoordMm(g.sweepDeg);
  }
  if (e0.kind === 'line' && !e1) {
    const a = resolvePoint(sketch.entities, e0.startPointId, positions);
    const b = resolvePoint(sketch.entities, e0.endPointId, positions);
    return a && b ? roundCoordMm(computeLineMetrics(a, b).angleDeg) : null;
  }
  if (e0.kind === 'line' && e1?.kind === 'line') {
    const a1 = resolvePoint(sketch.entities, e0.startPointId, positions);
    const a2 = resolvePoint(sketch.entities, e0.endPointId, positions);
    const b1 = resolvePoint(sketch.entities, e1.startPointId, positions);
    const b2 = resolvePoint(sketch.entities, e1.endPointId, positions);
    return a1 && a2 && b1 && b2 ? measureLineAngleBetween(a1, a2, b1, b2) : null;
  }
  return null;
}

function measureDistanceKinds(
  sketch: SketchNode,
  kind: 'distance' | 'distance-x' | 'distance-y',
  e0: SketchEntity,
  e1: SketchEntity | undefined,
  positions?: Readonly<Record<NodeId, Vec2Mm>>,
  circleDiameters?: Readonly<Record<NodeId, number>>,
): number | null {
  if (kind === 'distance' && e1) {
    if (e0.kind === 'point' && e1.kind === 'point') {
      const a = resolvePoint(sketch.entities, e0.id, positions);
      const b = resolvePoint(sketch.entities, e1.id, positions);
      return a && b ? roundCoordMm(distanceMm(a, b)) : null;
    }
    if (e0.kind === 'line' && e1.kind === 'line') {
      const refLine =
        e1.reference === true && e0.reference !== true
          ? e1
          : e0.reference === true && e1.reference !== true
            ? e0
            : e1;
      const sketchLine = refLine === e1 ? e0 : e1;
      const s1 = resolvePoint(sketch.entities, sketchLine.startPointId, positions);
      const s2 = resolvePoint(sketch.entities, sketchLine.endPointId, positions);
      const r1 = resolvePoint(sketch.entities, refLine.startPointId, positions);
      const r2 = resolvePoint(sketch.entities, refLine.endPointId, positions);
      if (!s1 || !s2 || !r1 || !r2) return null;
      const mid = { x: (s1.x + s2.x) / 2, y: (s1.y + s2.y) / 2 };
      return roundCoordMm(pointToLineDistanceMm(mid, r1, r2));
    }
    const pt = e0.kind === 'point' ? e0 : e1.kind === 'point' ? e1 : null;
    const ln = e0.kind === 'line' ? e0 : e1.kind === 'line' ? e1 : null;
    if (pt && ln) {
      const p = resolvePoint(sketch.entities, pt.id, positions);
      const a = resolvePoint(sketch.entities, ln.startPointId, positions);
      const b = resolvePoint(sketch.entities, ln.endPointId, positions);
      return p && a && b ? roundCoordMm(pointToLineDistanceMm(p, a, b)) : null;
    }
    const cir = e0.kind === 'circle' ? e0 : e1.kind === 'circle' ? e1 : null;
    if (pt && cir && pt.id !== cir.centerPointId) {
      const p = resolvePoint(sketch.entities, pt.id, positions);
      const c = resolvePoint(sketch.entities, cir.centerPointId, positions);
      if (!p || !c) return null;
      const r = (circleDiameters?.[cir.id] ?? cir.diameterMm) / 2;
      return roundCoordMm(Math.abs(distanceMm(p, c) - r));
    }
    return null;
  }
  if (e0.kind === 'point') {
    const a = resolvePoint(sketch.entities, e0.id, positions);
    if (!a) return null;
    if (!e1) return roundCoordMm(kind === 'distance-x' ? a.x : a.y);
    if (e1.kind === 'point') {
      const b = resolvePoint(sketch.entities, e1.id, positions);
      return b ? roundCoordMm(kind === 'distance-x' ? b.x - a.x : b.y - a.y) : null;
    }
  }
  return null;
}

/** Measures the current geometric value of a SketchDimension (mm for lengths, deg for angles). */
export function measureDimensionValue(
  sketch: SketchNode,
  dim: Pick<SketchDimension, 'kind' | 'entityIds'>,
  positions?: Readonly<Record<NodeId, Vec2Mm>>,
  circleDiameters?: Readonly<Record<NodeId, number>>,
): number | null {
  const e0 = dim.entityIds[0] ? sketch.entities[dim.entityIds[0]] : undefined;
  const e1 = dim.entityIds[1] ? sketch.entities[dim.entityIds[1]] : undefined;
  if (!e0) return null;
  if (dim.kind === 'length' && e0.kind === 'line') {
    const a = resolvePoint(sketch.entities, e0.startPointId, positions);
    const b = resolvePoint(sketch.entities, e0.endPointId, positions);
    return a && b ? roundCoordMm(distanceMm(a, b)) : null;
  }
  if (dim.kind === 'diameter' && e0.kind === 'circle') {
    return roundCoordMm(circleDiameters?.[e0.id] ?? e0.diameterMm);
  }
  if (dim.kind === 'radius' || dim.kind === 'angle') {
    return measureArcOrAngle(sketch, dim.kind, e0, e1, positions, circleDiameters);
  }
  if (dim.kind === 'distance' || dim.kind === 'distance-x' || dim.kind === 'distance-y') {
    return measureDistanceKinds(sketch, dim.kind, e0, e1, positions, circleDiameters);
  }
  return null;
}

/** Returns a new SketchNode with solved point positions and circle diameters applied (pure). */
export function applySolveResultToSketch(
  sketch: SketchNode,
  result: Pick<SketchSolveResult, 'ok' | 'positions' | 'circleDiameters'>,
): SketchNode {
  if (!result.ok) {
    return sketch;
  }
  const nextEntities: Record<NodeId, SketchEntity> = { ...sketch.entities };
  for (const [id, entity] of Object.entries(sketch.entities)) {
    if (entity.reference === true) continue;
    if (entity.kind === 'point') {
      const pos = result.positions[id];
      if (pos) {
        nextEntities[id] = { ...entity, xMm: pos.x, yMm: pos.y };
      }
    } else if (entity.kind === 'circle') {
      const dia = result.circleDiameters?.[id];
      if (dia !== undefined) {
        nextEntities[id] = { ...entity, diameterMm: dia };
      }
    }
  }
  const nextDims: Record<NodeId, SketchDimension> = { ...sketch.dimensions };
  const tempSketch: SketchNode = { ...sketch, entities: nextEntities };
  for (const [id, dim] of Object.entries(sketch.dimensions)) {
    if (!dim.locked || dim.reference) {
      const measured = measureDimensionValue(tempSketch, dim);
      if (measured !== null && Math.abs(measured - dim.value) > EPS_MM) {
        nextDims[id] = { ...dim, value: measured };
      }
    }
  }
  return { ...tempSketch, dimensions: nextDims };
}

/** Builds undoable document commands to commit solved positions, circle diameters, and non-driving dims. */
export function buildApplySolveCommands(
  sketch: SketchNode,
  result: Pick<SketchSolveResult, 'ok' | 'positions' | 'circleDiameters'>,
  skipDimensionIds?: ReadonlySet<NodeId>,
): readonly Command[] {
  if (!result.ok) {
    return [];
  }
  const commands: Command[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.reference === true) continue;
    if (entity.kind === 'point') {
      const nextPos = result.positions[entity.id];
      if (
        nextPos &&
        (Math.abs(nextPos.x - entity.xMm) > EPS_MM || Math.abs(nextPos.y - entity.yMm) > EPS_MM)
      ) {
        commands.push(updateSketchPointCommand(sketch.id, entity.id, nextPos.x, nextPos.y));
      }
    } else if (entity.kind === 'circle') {
      const nextDia = result.circleDiameters?.[entity.id];
      if (nextDia !== undefined && Math.abs(nextDia - entity.diameterMm) > EPS_MM) {
        commands.push(updateSketchCircleCommand(sketch.id, entity.id, nextDia));
      }
    }
  }

  for (const dim of Object.values(sketch.dimensions)) {
    if (skipDimensionIds?.has(dim.id)) {
      continue;
    }
    if (!dim.locked || dim.reference) {
      const measured = measureDimensionValue(sketch, dim, result.positions, result.circleDiameters);
      if (measured !== null && Math.abs(measured - dim.value) > EPS_MM) {
        commands.push(updateSketchDimensionCommand(sketch.id, dim.id, { value: measured }));
      }
    }
  }
  return commands;
}
