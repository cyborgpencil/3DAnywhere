import type {
  NodeId,
  SketchArcEntity,
  SketchConstraint,
  SketchDimension,
  SketchEntity,
  Vec2Mm,
} from '@3da/core';
import type { SketchPrimitive } from '@salusoft89/planegcs';
import { computeThreePointArc } from '../geometry/arcMath';
import { ellipseFocus1Mm, normalizeEllipseRadii } from '../geometry/ellipseMath';
import { isLineAlreadyParallelTo } from './lineParallelCheck';
import { mapConstraintToPrimitives } from './planegcsConstraintMap';
import type { SketchSolveInput } from './types';

export type ConstraintRefEntry = {
  readonly id: NodeId;
  readonly source: 'constraint' | 'dimension';
};

export type ArcSolverMeta = {
  readonly arcId: NodeId;
  readonly centerId: string;
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly midPointId: NodeId;
  readonly ccw: boolean;
  readonly externalMidPoint: boolean;
};

export type MappedPlanegcsModel = {
  readonly primitives: readonly SketchPrimitive[];
  readonly constraintRefs: ReadonlyMap<string, ConstraintRefEntry>;
  readonly arcs: readonly ArcSolverMeta[];
  readonly pointIds: readonly NodeId[];
  readonly circleIds: readonly NodeId[];
  readonly skippedConflicts: readonly {
    readonly id: NodeId;
    readonly source: 'constraint' | 'dimension';
    readonly reason: string;
    readonly relatedIds: readonly NodeId[];
  }[];
};

const DEG_TO_RAD = Math.PI / 180;

function normalizePositiveRad(rad: number): number {
  const twoPi = Math.PI * 2;
  const mod = rad % twoPi;
  return mod < 0 ? mod + twoPi : mod;
}

function getPoint(entities: Readonly<Record<NodeId, SketchEntity>>, id: NodeId): Vec2Mm | null {
  const e = entities[id];
  return e?.kind === 'point' ? { x: e.xMm, y: e.yMm } : null;
}

function collectExternalRefs(input: SketchSolveInput): ReadonlySet<NodeId> {
  const external = new Set<NodeId>();
  for (const entity of Object.values(input.entities)) {
    if (entity.kind === 'line') {
      external.add(entity.startPointId);
      external.add(entity.endPointId);
    } else if (entity.kind === 'circle' || entity.kind === 'ellipse') {
      external.add(entity.centerPointId);
    } else if (entity.kind === 'arc') {
      external.add(entity.startPointId);
      external.add(entity.endPointId);
    }
  }
  for (const c of Object.values(input.constraints)) {
    for (const id of c.entityIds) external.add(id);
  }
  for (const d of Object.values(input.dimensions)) {
    if (d.locked && !d.reference) {
      for (const id of d.entityIds) external.add(id);
    }
  }
  if (input.dragTarget) {
    external.add(input.dragTarget.pointId);
  }
  return external;
}

function buildArcPrimitives(
  arc: SketchArcEntity,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  externalRefs: ReadonlySet<NodeId>,
  primitives: SketchPrimitive[],
): ArcSolverMeta | null {
  const s = getPoint(entities, arc.startPointId);
  const e = getPoint(entities, arc.endPointId);
  const m = getPoint(entities, arc.midPointId);
  if (!s || !e || !m) return null;
  const geom = computeThreePointArc(s, e, m);
  if (geom.isCollinear || geom.radiusMm <= 1e-6) return null;

  const centerId = `__arc_c_${arc.id}`;
  primitives.push({
    id: centerId,
    type: 'point',
    x: geom.centerMm.x,
    y: geom.centerMm.y,
    fixed: false,
  });

  const gcsStartId = geom.ccw ? arc.startPointId : arc.endPointId;
  const gcsEndId = geom.ccw ? arc.endPointId : arc.startPointId;
  const startRad = normalizePositiveRad(
    (geom.ccw ? geom.startAngleDeg : geom.endAngleDeg) * DEG_TO_RAD,
  );
  const endRad = startRad + geom.sweepDeg * DEG_TO_RAD;

  primitives.push({
    id: arc.id,
    type: 'arc',
    c_id: centerId,
    start_id: gcsStartId,
    end_id: gcsEndId,
    start_angle: startRad,
    end_angle: endRad,
    radius: geom.radiusMm,
  });
  primitives.push({ id: `__arc_rules_${arc.id}`, type: 'arc_rules', a_id: arc.id });
  const externalMidPoint = externalRefs.has(arc.midPointId);
  if (externalMidPoint) {
    primitives.push({
      id: `__arc_mid_on_${arc.id}`,
      type: 'point_on_arc',
      p_id: arc.midPointId,
      a_id: arc.id,
    });
  }
  return {
    arcId: arc.id,
    centerId,
    startPointId: arc.startPointId,
    endPointId: arc.endPointId,
    midPointId: arc.midPointId,
    ccw: geom.ccw,
    externalMidPoint,
  };
}

function mapAngleDimension(
  baseId: string,
  valueDeg: number,
  e0: SketchEntity,
  e1: SketchEntity | undefined,
  push: (p: SketchPrimitive) => void,
): boolean {
  const rad = valueDeg * DEG_TO_RAD;
  if (e0.kind === 'arc') {
    push({
      id: baseId,
      type: 'difference',
      param1: { o_id: e0.id, prop: 'start_angle' },
      param2: { o_id: e0.id, prop: 'end_angle' },
      difference: rad,
    });
    return true;
  }
  if (e0.kind === 'line' && !e1) {
    push({
      id: baseId,
      type: 'p2p_angle',
      p1_id: e0.startPointId,
      p2_id: e0.endPointId,
      angle: rad,
    });
    return true;
  }
  if (e0.kind === 'line' && e1?.kind === 'line') {
    push({ id: baseId, type: 'l2l_angle_ll', l1_id: e0.id, l2_id: e1.id, angle: rad });
    return true;
  }
  return false;
}

function mapDistanceDimension(
  baseId: string,
  dim: SketchDimension,
  e0: SketchEntity,
  e1: SketchEntity | undefined,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
  push: (p: SketchPrimitive) => void,
): boolean {
  if (dim.kind === 'distance') {
    if (e0.kind === 'point' && e1?.kind === 'point') {
      push({ id: baseId, type: 'p2p_distance', p1_id: e0.id, p2_id: e1.id, distance: dim.value });
      return true;
    }
    if (e0.kind === 'line' && e1?.kind === 'line') {
      const refLine =
        e1.reference === true && e0.reference !== true
          ? e1
          : e0.reference === true && e1.reference !== true
            ? e0
            : e1;
      const sketchLine = refLine === e1 ? e0 : e1;
      push({
        id: baseId,
        type: 'p2l_distance',
        p_id: sketchLine.startPointId,
        l_id: refLine.id,
        distance: dim.value,
      });
      if (!isLineAlreadyParallelTo(sketchLine, refLine, entities, constraints)) {
        push({ id: `${baseId}:par`, type: 'parallel', l1_id: sketchLine.id, l2_id: refLine.id });
      }
      return true;
    }
    const pt = e0.kind === 'point' ? e0 : e1?.kind === 'point' ? e1 : null;
    const ln = e0.kind === 'line' ? e0 : e1?.kind === 'line' ? e1 : null;
    if (pt && ln) {
      push({ id: baseId, type: 'p2l_distance', p_id: pt.id, l_id: ln.id, distance: dim.value });
      return true;
    }
    const cir = e0.kind === 'circle' ? e0 : e1?.kind === 'circle' ? e1 : null;
    if (pt && cir && pt.id !== cir.centerPointId) {
      push({ id: baseId, type: 'p2cdistance', p_id: pt.id, c_id: cir.id, distance: dim.value });
      return true;
    }
    return false;
  }
  const prop = dim.kind === 'distance-x' ? 'x' : 'y';
  if (e0.kind === 'point' && !e1) {
    push(
      prop === 'x'
        ? { id: baseId, type: 'coordinate_x', p_id: e0.id, x: dim.value }
        : { id: baseId, type: 'coordinate_y', p_id: e0.id, y: dim.value },
    );
    return true;
  }
  if (e0.kind === 'point' && e1?.kind === 'point') {
    push({
      id: baseId,
      type: 'difference',
      param1: { o_id: e0.id, prop },
      param2: { o_id: e1.id, prop },
      difference: dim.value,
    });
    return true;
  }
  return false;
}

function mapDrivingDimensionToPrimitives(
  dim: SketchDimension,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
  push: (p: SketchPrimitive) => void,
): boolean {
  const e0 = dim.entityIds[0] ? entities[dim.entityIds[0]] : undefined;
  const e1 = dim.entityIds[1] ? entities[dim.entityIds[1]] : undefined;
  if (!e0 || (dim.entityIds.length > 1 && !e1)) return false;
  const baseId = `d:${dim.id}`;

  if (dim.kind === 'length' && e0.kind === 'line') {
    push({
      id: baseId,
      type: 'p2p_distance',
      p1_id: e0.startPointId,
      p2_id: e0.endPointId,
      distance: dim.value,
    });
    return true;
  }
  if (dim.kind === 'diameter' && e0.kind === 'circle') {
    push({ id: baseId, type: 'circle_diameter', c_id: e0.id, diameter: dim.value });
    return true;
  }
  if (dim.kind === 'radius') {
    if (e0.kind === 'arc') {
      push({ id: baseId, type: 'arc_radius', a_id: e0.id, radius: dim.value });
      return true;
    }
    if (e0.kind === 'circle') {
      push({ id: baseId, type: 'circle_radius', c_id: e0.id, radius: dim.value });
      return true;
    }
    return false;
  }
  if (dim.kind === 'angle') {
    return mapAngleDimension(baseId, dim.value, e0, e1, push);
  }
  return mapDistanceDimension(baseId, dim, e0, e1, entities, constraints, push);
}

function collectReferencePointIds(
  entities: Readonly<Record<NodeId, SketchEntity>>,
): ReadonlySet<NodeId> {
  const refPoints = new Set<NodeId>();
  for (const entity of Object.values(entities)) {
    if (entity.reference !== true) continue;
    if (entity.kind === 'point') {
      refPoints.add(entity.id);
    } else if (entity.kind === 'line') {
      refPoints.add(entity.startPointId);
      refPoints.add(entity.endPointId);
    } else if (entity.kind === 'circle' || entity.kind === 'ellipse') {
      refPoints.add(entity.centerPointId);
    } else if (entity.kind === 'arc') {
      refPoints.add(entity.startPointId);
      refPoints.add(entity.endPointId);
      refPoints.add(entity.midPointId);
    } else {
      for (const pid of entity.controlPointIds) refPoints.add(pid);
    }
  }
  return refPoints;
}

function buildEllipsePrimitives(
  entity: Extract<SketchEntity, { kind: 'ellipse' }>,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  primitives: SketchPrimitive[],
): void {
  if (entity.majorRadiusMm <= 0 || entity.minorRadiusMm <= 0) return;
  const center = getPoint(entities, entity.centerPointId);
  if (!center) return;
  const norm = normalizeEllipseRadii(entity.majorRadiusMm, entity.minorRadiusMm, entity.angleDeg);
  const focus = ellipseFocus1Mm(center, norm.majorRadiusMm, norm.minorRadiusMm, norm.angleDeg);
  const focusId = `__ellipse_f1_${entity.id}`;
  primitives.push({ id: focusId, type: 'point', x: focus.x, y: focus.y, fixed: false });
  primitives.push({
    id: entity.id,
    type: 'ellipse',
    c_id: entity.centerPointId,
    focus1_id: focusId,
    radmin: norm.minorRadiusMm,
  });
  primitives.push(
    {
      id: `__ellipse_fx_${entity.id}`,
      type: 'difference',
      param1: { o_id: focusId, prop: 'x' },
      param2: { o_id: entity.centerPointId, prop: 'x' },
      difference: focus.x - center.x,
    },
    {
      id: `__ellipse_fy_${entity.id}`,
      type: 'difference',
      param1: { o_id: focusId, prop: 'y' },
      param2: { o_id: entity.centerPointId, prop: 'y' },
      difference: focus.y - center.y,
    },
    {
      id: `__ellipse_rmin_${entity.id}`,
      type: 'equal',
      param1: { o_id: entity.id, prop: 'radmin' },
      param2: norm.minorRadiusMm,
    },
  );
}

function pushGeometryPrimitives(input: SketchSolveInput, primitives: SketchPrimitive[]) {
  const arcs: ArcSolverMeta[] = [];
  const arcCenters = new Map<NodeId, string>();
  const pointIds: NodeId[] = [];
  const circleIds: NodeId[] = [];
  const externalRefs = collectExternalRefs(input);
  const refPointIds = collectReferencePointIds(input.entities);
  const internalArcMids = new Set<NodeId>(
    Object.values(input.entities)
      .filter((e): e is SketchArcEntity => e.kind === 'arc' && !externalRefs.has(e.midPointId))
      .map((e) => e.midPointId),
  );

  for (const entity of Object.values(input.entities)) {
    if (entity.kind === 'point' && !internalArcMids.has(entity.id)) {
      pointIds.push(entity.id);
      primitives.push({
        id: entity.id,
        type: 'point',
        x: entity.xMm,
        y: entity.yMm,
        fixed: refPointIds.has(entity.id),
      });
    }
  }
  for (const entity of Object.values(input.entities)) {
    if (entity.kind === 'line') {
      if (
        input.entities[entity.startPointId]?.kind === 'point' &&
        input.entities[entity.endPointId]?.kind === 'point'
      ) {
        primitives.push({
          id: entity.id,
          type: 'line',
          p1_id: entity.startPointId,
          p2_id: entity.endPointId,
        });
      }
    } else if (
      entity.kind === 'circle' &&
      input.entities[entity.centerPointId]?.kind === 'point' &&
      entity.diameterMm > 0
    ) {
      circleIds.push(entity.id);
      primitives.push({
        id: entity.id,
        type: 'circle',
        c_id: entity.centerPointId,
        radius: entity.diameterMm / 2,
      });
      if (entity.reference === true) {
        primitives.push({
          id: `__ref_cir_r_${entity.id}`,
          type: 'circle_radius',
          c_id: entity.id,
          radius: entity.diameterMm / 2,
        });
      }
    } else if (entity.kind === 'arc') {
      const meta = buildArcPrimitives(entity, input.entities, externalRefs, primitives);
      if (meta) {
        arcs.push(meta);
        arcCenters.set(meta.arcId, meta.centerId);
      }
    } else if (entity.kind === 'ellipse') {
      buildEllipsePrimitives(entity, input.entities, primitives);
    }
  }
  return { arcs, arcCenters, pointIds, circleIds };
}

/** Converts a SketchSolveInput into planegcs primitives and reverse ID lookup maps. */
export function buildPlanegcsModel(input: SketchSolveInput): MappedPlanegcsModel {
  const primitives: SketchPrimitive[] = [];
  const constraintRefs = new Map<string, ConstraintRefEntry>();
  const skippedConflicts: MappedPlanegcsModel['skippedConflicts'][number][] = [];
  const { arcs, arcCenters, pointIds, circleIds } = pushGeometryPrimitives(input, primitives);

  for (const constraint of Object.values(input.constraints)) {
    const ok = mapConstraintToPrimitives(constraint, input.entities, arcCenters, (p) => {
      constraintRefs.set(p.id, { id: constraint.id, source: 'constraint' });
      primitives.push(p);
    });
    if (!ok) {
      skippedConflicts.push({
        id: constraint.id,
        source: 'constraint',
        reason: `Invalid or missing entities for ${constraint.kind} constraint.`,
        relatedIds: [...constraint.entityIds],
      });
    }
  }

  for (const dim of Object.values(input.dimensions)) {
    if (!dim.locked || dim.reference) continue;
    const ok = mapDrivingDimensionToPrimitives(dim, input.entities, input.constraints, (p) => {
      constraintRefs.set(p.id, { id: dim.id, source: 'dimension' });
      primitives.push(p);
    });
    if (!ok) {
      skippedConflicts.push({
        id: dim.id,
        source: 'dimension',
        reason: `Invalid or missing entities for ${dim.kind} dimension.`,
        relatedIds: [...dim.entityIds],
      });
    }
  }

  if (input.dragTarget && input.entities[input.dragTarget.pointId]?.kind === 'point') {
    primitives.push(
      {
        id: '__drag_x',
        type: 'coordinate_x',
        p_id: input.dragTarget.pointId,
        x: input.dragTarget.targetMm.x,
        temporary: true,
      },
      {
        id: '__drag_y',
        type: 'coordinate_y',
        p_id: input.dragTarget.pointId,
        y: input.dragTarget.targetMm.y,
        temporary: true,
      },
    );
  }

  return { primitives, constraintRefs, arcs, pointIds, circleIds, skippedConflicts };
}
