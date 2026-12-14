import type { NodeId, SketchConstraint, SketchEntity, Vec2Mm } from '@3da/core';
import type { SketchPrimitive } from '@salusoft89/planegcs';
import { computeThreePointArc } from '../geometry/arcMath';

function getPoint(entities: Readonly<Record<NodeId, SketchEntity>>, id: NodeId): Vec2Mm | null {
  const e = entities[id];
  return e?.kind === 'point' ? { x: e.xMm, y: e.yMm } : null;
}

function getCenterPointId(
  entity: SketchEntity,
  arcCenters: ReadonlyMap<NodeId, string>,
): string | null {
  if (entity.kind === 'point') return entity.id;
  if (entity.kind === 'circle' || entity.kind === 'ellipse') return entity.centerPointId;
  if (entity.kind === 'arc') return arcCenters.get(entity.id) ?? null;
  return null;
}

function mapCoincident(
  cid: string,
  a: SketchEntity,
  b: SketchEntity,
  push: (p: SketchPrimitive) => void,
): boolean {
  if (a.kind === 'point' && b.kind === 'point') {
    push({ id: cid, type: 'p2p_coincident', p1_id: a.id, p2_id: b.id });
    return true;
  }
  const pt = a.kind === 'point' ? a : b.kind === 'point' ? b : null;
  const other = pt === a ? b : a;
  if (!pt) return false;
  if (other.kind === 'line') {
    push({ id: cid, type: 'point_on_line_pl', p_id: pt.id, l_id: other.id });
    return true;
  }
  if (other.kind === 'circle') {
    push({ id: cid, type: 'point_on_circle', p_id: pt.id, c_id: other.id });
    return true;
  }
  if (other.kind === 'arc') {
    push({ id: cid, type: 'point_on_arc', p_id: pt.id, a_id: other.id });
    return true;
  }
  if (other.kind === 'ellipse') {
    push({ id: cid, type: 'point_on_ellipse', p_id: pt.id, e_id: other.id });
    return true;
  }
  return false;
}

function mapPerpendicular(
  cid: string,
  a: SketchEntity,
  b: SketchEntity,
  push: (p: SketchPrimitive) => void,
): boolean {
  if (a.kind === 'line' && b.kind === 'line') {
    push({ id: cid, type: 'perpendicular_ll', l1_id: a.id, l2_id: b.id });
    return true;
  }
  const line = a.kind === 'line' ? a : b.kind === 'line' ? b : null;
  const arc = a.kind === 'arc' ? a : b.kind === 'arc' ? b : null;
  if (line && arc) {
    push({
      id: cid,
      type: 'perpendicular_line2arc',
      p1_id: line.startPointId,
      p2_id: line.endPointId,
      a_id: arc.id,
    });
    return true;
  }
  if (a.kind === 'arc' && b.kind === 'arc') {
    push({
      id: cid,
      type: 'perpendicular_arc2arc',
      a1_id: a.id,
      reverse1: false,
      a2_id: b.id,
      reverse2: false,
    });
    return true;
  }
  return false;
}

function mapTangent(
  cid: string,
  a: SketchEntity,
  b: SketchEntity,
  push: (p: SketchPrimitive) => void,
): boolean {
  const [e1, e2] = a.kind === 'line' || (a.kind === 'circle' && b.kind === 'arc') ? [a, b] : [b, a];
  if (e1.kind === 'line' && e2.kind === 'circle') {
    push({ id: cid, type: 'tangent_lc', l_id: e1.id, c_id: e2.id });
    return true;
  }
  if (e1.kind === 'line' && e2.kind === 'arc') {
    push({ id: cid, type: 'tangent_la', l_id: e1.id, a_id: e2.id });
    return true;
  }
  if (e1.kind === 'circle' && e2.kind === 'circle') {
    push({ id: cid, type: 'tangent_cc', c1_id: e1.id, c2_id: e2.id });
    return true;
  }
  if (e1.kind === 'circle' && e2.kind === 'arc') {
    push({ id: cid, type: 'tangent_ca', c_id: e1.id, a_id: e2.id });
    return true;
  }
  if (e1.kind === 'arc' && e2.kind === 'arc') {
    push({ id: cid, type: 'tangent_aa', a1_id: e1.id, a2_id: e2.id });
    return true;
  }
  return false;
}

function mapEqual(
  cid: string,
  a: SketchEntity,
  b: SketchEntity,
  push: (p: SketchPrimitive) => void,
): boolean {
  if (a.kind === 'line' && b.kind === 'line') {
    push({ id: cid, type: 'equal_length', l1_id: a.id, l2_id: b.id });
    return true;
  }
  if (a.kind === 'circle' && b.kind === 'circle') {
    push({ id: cid, type: 'equal_radius_cc', c1_id: a.id, c2_id: b.id });
    return true;
  }
  if (a.kind === 'arc' && b.kind === 'arc') {
    push({ id: cid, type: 'equal_radius_aa', a1_id: a.id, a2_id: b.id });
    return true;
  }
  const circle = a.kind === 'circle' ? a : b.kind === 'circle' ? b : null;
  const arc = a.kind === 'arc' ? a : b.kind === 'arc' ? b : null;
  if (circle && arc) {
    push({ id: cid, type: 'equal_radius_ca', c1_id: circle.id, a2_id: arc.id });
    return true;
  }
  return false;
}

function mapFixEntity(
  baseId: string,
  entity: SketchEntity,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  push: (p: SketchPrimitive) => void,
): boolean {
  if (entity.kind === 'point') {
    push({ id: `${baseId}:x`, type: 'coordinate_x', p_id: entity.id, x: entity.xMm });
    push({ id: `${baseId}:y`, type: 'coordinate_y', p_id: entity.id, y: entity.yMm });
    return true;
  }
  if (entity.kind === 'line') {
    const a = getPoint(entities, entity.startPointId);
    const b = getPoint(entities, entity.endPointId);
    if (!a || !b) return false;
    push({ id: `${baseId}:sx`, type: 'coordinate_x', p_id: entity.startPointId, x: a.x });
    push({ id: `${baseId}:sy`, type: 'coordinate_y', p_id: entity.startPointId, y: a.y });
    push({ id: `${baseId}:ex`, type: 'coordinate_x', p_id: entity.endPointId, x: b.x });
    push({ id: `${baseId}:ey`, type: 'coordinate_y', p_id: entity.endPointId, y: b.y });
    return true;
  }
  if (entity.kind === 'circle') {
    const c = getPoint(entities, entity.centerPointId);
    if (!c) return false;
    push({ id: `${baseId}:cx`, type: 'coordinate_x', p_id: entity.centerPointId, x: c.x });
    push({ id: `${baseId}:cy`, type: 'coordinate_y', p_id: entity.centerPointId, y: c.y });
    push({
      id: `${baseId}:d`,
      type: 'circle_diameter',
      c_id: entity.id,
      diameter: entity.diameterMm,
    });
    return true;
  }
  if (entity.kind === 'arc') {
    const s = getPoint(entities, entity.startPointId);
    const e = getPoint(entities, entity.endPointId);
    const m = getPoint(entities, entity.midPointId);
    if (!s || !e || !m) return false;
    const g = computeThreePointArc(s, e, m);
    push({ id: `${baseId}:sx`, type: 'coordinate_x', p_id: entity.startPointId, x: s.x });
    push({ id: `${baseId}:sy`, type: 'coordinate_y', p_id: entity.startPointId, y: s.y });
    push({ id: `${baseId}:ex`, type: 'coordinate_x', p_id: entity.endPointId, x: e.x });
    push({ id: `${baseId}:ey`, type: 'coordinate_y', p_id: entity.endPointId, y: e.y });
    if (!g.isCollinear) {
      push({ id: `${baseId}:r`, type: 'arc_radius', a_id: entity.id, radius: g.radiusMm });
    }
    return true;
  }
  return false;
}

function mapHorizontalOrVertical(
  baseId: string,
  kind: 'horizontal' | 'vertical',
  resolved: readonly SketchEntity[],
  push: (p: SketchPrimitive) => void,
): boolean {
  const [e0, e1] = resolved;
  if (!e0) return false;
  if (e0.kind === 'line') {
    resolved.forEach((ent, i) => {
      if (ent.kind === 'line') {
        const id = i === 0 ? baseId : `${baseId}:${String(i)}`;
        push(
          kind === 'horizontal'
            ? { id, type: 'horizontal_l', l_id: ent.id }
            : { id, type: 'vertical_l', l_id: ent.id },
        );
      }
    });
    return true;
  }
  if (e0.kind === 'point' && e1?.kind === 'point') {
    push(
      kind === 'horizontal'
        ? { id: baseId, type: 'horizontal_pp', p1_id: e0.id, p2_id: e1.id }
        : { id: baseId, type: 'vertical_pp', p1_id: e0.id, p2_id: e1.id },
    );
    return true;
  }
  return false;
}

function mapSymmetric(
  baseId: string,
  ents: readonly SketchEntity[],
  push: (p: SketchPrimitive) => void,
): boolean {
  const [e0, e1, e2] = ents;
  if (!e0 || !e1 || !e2) return false;
  if (e0.kind === 'point' && e1.kind === 'point' && e2.kind === 'line') {
    push({ id: baseId, type: 'p2p_symmetric_ppl', p1_id: e0.id, p2_id: e1.id, l_id: e2.id });
    return true;
  }
  if (e0.kind === 'point' && e1.kind === 'point' && e2.kind === 'point') {
    push({ id: baseId, type: 'p2p_symmetric_ppp', p1_id: e0.id, p2_id: e1.id, p_id: e2.id });
    return true;
  }
  if (e0.kind === 'line' && e1.kind === 'line' && e2.kind === 'line') {
    push({
      id: `${baseId}:s`,
      type: 'p2p_symmetric_ppl',
      p1_id: e0.startPointId,
      p2_id: e1.startPointId,
      l_id: e2.id,
    });
    push({
      id: `${baseId}:e`,
      type: 'p2p_symmetric_ppl',
      p1_id: e0.endPointId,
      p2_id: e1.endPointId,
      l_id: e2.id,
    });
    return true;
  }
  return false;
}

/** Maps a single SketchConstraint onto one or more planegcs constraint primitives. */
export function mapConstraintToPrimitives(
  constraint: SketchConstraint,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  arcCenters: ReadonlyMap<NodeId, string>,
  push: (p: SketchPrimitive) => void,
): boolean {
  const resolved: SketchEntity[] = [];
  for (const eid of constraint.entityIds) {
    const ent = entities[eid];
    if (!ent) return false;
    resolved.push(ent);
  }
  const baseId = `c:${constraint.id}`;
  const [e0, e1] = resolved;
  if (!e0) return false;

  switch (constraint.kind) {
    case 'coincident':
      return e1 ? mapCoincident(baseId, e0, e1, push) : false;
    case 'horizontal':
    case 'vertical':
      return mapHorizontalOrVertical(baseId, constraint.kind, resolved, push);
    case 'parallel':
      if (e0.kind === 'line' && e1?.kind === 'line') {
        push({ id: baseId, type: 'parallel', l1_id: e0.id, l2_id: e1.id });
        return true;
      }
      return false;
    case 'perpendicular':
      return e1 ? mapPerpendicular(baseId, e0, e1, push) : false;
    case 'tangent':
      return e1 ? mapTangent(baseId, e0, e1, push) : false;
    case 'concentric': {
      const c1 = getCenterPointId(e0, arcCenters);
      const c2 = e1 ? getCenterPointId(e1, arcCenters) : null;
      if (!c1 || !c2 || c1 === c2) return false;
      push({ id: baseId, type: 'p2p_coincident', p1_id: c1, p2_id: c2 });
      return true;
    }
    case 'equal':
      return e1 ? mapEqual(baseId, e0, e1, push) : false;
    case 'midpoint': {
      const pt = e0.kind === 'point' ? e0 : e1?.kind === 'point' ? e1 : null;
      const ln = e0.kind === 'line' ? e0 : e1?.kind === 'line' ? e1 : null;
      if (!pt || !ln) return false;
      push({
        id: baseId,
        type: 'p2p_symmetric_ppp',
        p1_id: ln.startPointId,
        p2_id: ln.endPointId,
        p_id: pt.id,
      });
      return true;
    }
    case 'symmetric':
      return mapSymmetric(baseId, resolved, push);
    case 'fix':
      return resolved.reduce(
        (ok, ent, i) =>
          mapFixEntity(i === 0 ? baseId : `${baseId}:${String(i)}`, ent, entities, push) || ok,
        false,
      );
    case 'along-x':
    case 'along-y':
    case 'along-z':
    case 'on-plane':
      return false;
  }
}
