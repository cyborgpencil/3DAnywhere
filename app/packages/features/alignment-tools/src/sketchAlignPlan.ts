import type { NodeId, SketchEntity, SketchNode } from '@3da/core';
import { SKETCH_ALIGN_HINTS } from './sketchAlignPick';
import {
  add,
  arcCenterFromThree,
  linesParallel,
  midpoint,
  nearestQuadrantTowardEdge,
  placeCircleOnEdge,
  type AlignVec2,
  type SketchAlignAnchor,
} from './sketchAlignMath';

export type SketchAlignRecord =
  | { readonly kind: 'tangent'; readonly entityIds: readonly [NodeId, NodeId] }
  | { readonly kind: 'coincident'; readonly entityIds: readonly [NodeId, NodeId] }
  | {
      readonly kind: 'coincident-pair';
      readonly pairs: readonly [readonly [NodeId, NodeId], readonly [NodeId, NodeId]];
    }
  | {
      readonly kind: 'distance';
      readonly entityIds: readonly [NodeId, NodeId];
      readonly value: number;
    }
  | { readonly kind: 'move' };

export type SketchPointMove = {
  readonly id: NodeId;
  readonly x: number;
  readonly y: number;
  readonly z?: number | undefined;
};

export type SketchAlignSuccess = {
  readonly ok: true;
  readonly anchor: SketchAlignAnchor | null;
  readonly showAnchors: boolean;
  readonly summary: string;
  readonly pointMoves: readonly SketchPointMove[];
  readonly ghostCircle: { readonly center: AlignVec2; readonly radius: number } | null;
  readonly ghostSegment: { readonly a: AlignVec2; readonly b: AlignVec2 } | null;
  readonly guideFrom: AlignVec2;
  readonly guideTo: AlignVec2;
  readonly record: SketchAlignRecord;
};

export type SketchAlignPlan = { readonly ok: false; readonly hint: string } | SketchAlignSuccess;

type LineEnds = {
  readonly id: NodeId;
  readonly a: AlignVec2;
  readonly b: AlignVec2;
  readonly aId: NodeId;
  readonly bId: NodeId;
};

function pt(sketch: SketchNode, id: NodeId): (AlignVec2 & { readonly z?: number }) | null {
  const entity = sketch.entities[id];
  if (entity?.kind !== 'point') return null;
  return entity.zMm === undefined
    ? { x: entity.xMm, y: entity.yMm }
    : { x: entity.xMm, y: entity.yMm, z: entity.zMm };
}

function lineEnds(sketch: SketchNode, entity: SketchEntity & { kind: 'line' }): LineEnds | null {
  const a = pt(sketch, entity.startPointId);
  const b = pt(sketch, entity.endPointId);
  if (!a || !b) return null;
  return { id: entity.id, a, b, aId: entity.startPointId, bId: entity.endPointId };
}

function circleOf(
  sketch: SketchNode,
  entity: SketchEntity,
): {
  readonly id: NodeId;
  readonly centerId: NodeId;
  readonly center: AlignVec2;
  readonly radius: number;
  readonly arc: boolean;
} | null {
  if (entity.kind === 'circle') {
    const center = pt(sketch, entity.centerPointId);
    if (!center || entity.diameterMm <= 0) return null;
    return {
      id: entity.id,
      centerId: entity.centerPointId,
      center,
      radius: entity.diameterMm / 2,
      arc: false,
    };
  }
  if (entity.kind !== 'arc') return null;
  const start = pt(sketch, entity.startPointId);
  const end = pt(sketch, entity.endPointId);
  const mid = pt(sketch, entity.midPointId);
  if (!start || !end || !mid) return null;
  const solved = arcCenterFromThree(start, end, mid);
  if (!solved || solved.radius <= 0) return null;
  return {
    id: entity.id,
    centerId: entity.midPointId,
    center: solved.center,
    radius: solved.radius,
    arc: true,
  };
}

function movePoint(sketch: SketchNode, id: NodeId, next: AlignVec2): SketchPointMove {
  const current = pt(sketch, id);
  return current?.z === undefined
    ? { id, x: next.x, y: next.y }
    : { id, x: next.x, y: next.y, z: current.z };
}

function circleRecord(input: {
  readonly arc: boolean;
  readonly anchor: SketchAlignAnchor;
  readonly offsetMm: number;
  readonly radius: number;
  readonly circleId: NodeId;
  readonly centerId: NodeId;
  readonly lineId: NodeId;
}): SketchAlignRecord {
  const tangent = input.anchor !== 'center' && Math.abs(input.offsetMm) < 1e-6;
  if (input.arc) {
    return tangent
      ? { kind: 'tangent', entityIds: [input.circleId, input.lineId] }
      : { kind: 'move' };
  }
  if (tangent) return { kind: 'tangent', entityIds: [input.circleId, input.lineId] };
  if (input.anchor === 'center' && Math.abs(input.offsetMm) < 1e-6) {
    return { kind: 'coincident', entityIds: [input.centerId, input.lineId] };
  }
  const gap = input.anchor === 'center' ? input.offsetMm : input.radius + input.offsetMm;
  return { kind: 'distance', entityIds: [input.centerId, input.lineId], value: Math.abs(gap) };
}

function planCircleToLine(
  sketch: SketchNode,
  from: NonNullable<ReturnType<typeof circleOf>>,
  line: LineEnds,
  anchor: SketchAlignAnchor | 'auto',
  offsetMm: number,
): SketchAlignPlan {
  const resolved =
    anchor === 'auto' ? nearestQuadrantTowardEdge(from.center, line.a, line.b) : anchor;
  if (!resolved) return { ok: false, hint: SKETCH_ALIGN_HINTS.edge };
  const placed = placeCircleOnEdge({
    center: from.center,
    radius: from.radius,
    anchor: resolved,
    a: line.a,
    b: line.b,
    offsetMm,
  });
  if (!placed) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
  const oldTouch =
    resolved === 'center'
      ? from.center
      : add(from.center, {
          x: (resolved === 'right' ? 1 : resolved === 'left' ? -1 : 0) * from.radius,
          y: (resolved === 'top' ? 1 : resolved === 'bottom' ? -1 : 0) * from.radius,
        });
  const moves = from.arc
    ? arcMoves(sketch, sketch.entities[from.id], placed.delta)
    : [movePoint(sketch, from.centerId, placed.newCenter)];
  if (!moves) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
  const name =
    resolved === 'center' ? 'Center' : resolved.charAt(0).toUpperCase() + resolved.slice(1);
  return {
    ok: true,
    anchor: resolved,
    showAnchors: true,
    summary: `${name} to edge. Radius stays ${String(Math.round(from.radius * 2 * 1000) / 1000)} mm across.`,
    pointMoves: moves,
    ghostCircle: { center: placed.newCenter, radius: from.radius },
    ghostSegment: null,
    guideFrom: oldTouch,
    guideTo: placed.touch,
    record: circleRecord({
      arc: from.arc,
      anchor: resolved,
      offsetMm,
      radius: from.radius,
      circleId: from.id,
      centerId: from.centerId,
      lineId: line.id,
    }),
  };
}

function arcMoves(
  sketch: SketchNode,
  entity: SketchEntity | undefined,
  delta: AlignVec2,
): readonly SketchPointMove[] | null {
  if (entity?.kind !== 'arc') return null;
  const ids = [entity.startPointId, entity.endPointId, entity.midPointId];
  const moves: SketchPointMove[] = [];
  for (const id of ids) {
    const current = pt(sketch, id);
    if (!current || sketch.entities[id]?.reference === true) return null;
    moves.push(movePoint(sketch, id, add(current, delta)));
  }
  return moves;
}

function planPoint(
  sketch: SketchNode,
  pointId: NodeId,
  to: SketchEntity,
  offsetMm: number,
): SketchAlignPlan {
  const from = pt(sketch, pointId);
  if (!from || sketch.entities[pointId]?.reference === true) {
    return { ok: false, hint: SKETCH_ALIGN_HINTS.fixed };
  }
  if (to.kind === 'point') {
    const target = pt(sketch, to.id);
    if (!target) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
    return planPointToPoint(sketch, pointId, from, to.id, target, offsetMm);
  }
  if (to.kind !== 'line') return { ok: false, hint: SKETCH_ALIGN_HINTS.edge };
  const line = lineEnds(sketch, to);
  if (!line) return { ok: false, hint: SKETCH_ALIGN_HINTS.edge };
  const placed = placeCircleOnEdge({
    center: from,
    radius: 0,
    anchor: 'center',
    a: line.a,
    b: line.b,
    offsetMm,
  });
  if (!placed) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
  const record: SketchAlignRecord =
    Math.abs(offsetMm) < 1e-6
      ? { kind: 'coincident', entityIds: [pointId, line.id] }
      : { kind: 'distance', entityIds: [pointId, line.id], value: Math.abs(offsetMm) };
  return {
    ok: true,
    anchor: null,
    showAnchors: false,
    summary: 'Point to edge.',
    pointMoves: [movePoint(sketch, pointId, placed.newCenter)],
    ghostCircle: null,
    ghostSegment: null,
    guideFrom: from,
    guideTo: placed.newCenter,
    record,
  };
}

function planPointToPoint(
  sketch: SketchNode,
  pointId: NodeId,
  from: AlignVec2,
  targetId: NodeId,
  target: AlignVec2,
  offsetMm: number,
): SketchAlignSuccess {
  const vx = target.x - from.x;
  const vy = target.y - from.y;
  const len = Math.hypot(vx, vy);
  const travel = len < 1e-9 ? 0 : len - offsetMm;
  const delta =
    len < 1e-9 ? { x: offsetMm, y: 0 } : { x: (vx / len) * travel, y: (vy / len) * travel };
  const next = add(from, delta);
  const record: SketchAlignRecord =
    Math.abs(offsetMm) < 1e-6
      ? { kind: 'coincident', entityIds: [pointId, targetId] }
      : { kind: 'distance', entityIds: [pointId, targetId], value: Math.abs(offsetMm) };
  return {
    ok: true,
    anchor: null,
    showAnchors: false,
    summary: 'Point to point.',
    pointMoves: [movePoint(sketch, pointId, next)],
    ghostCircle: null,
    ghostSegment: null,
    guideFrom: from,
    guideTo: next,
    record,
  };
}

function planLineToLine(
  sketch: SketchNode,
  from: LineEnds,
  to: LineEnds,
  offsetMm: number,
): SketchAlignPlan {
  if (
    sketch.entities[from.aId]?.reference === true ||
    sketch.entities[from.bId]?.reference === true
  ) {
    return { ok: false, hint: SKETCH_ALIGN_HINTS.fixed };
  }
  const mid = midpoint(from.a, from.b);
  const placed = placeCircleOnEdge({
    center: mid,
    radius: 0,
    anchor: 'center',
    a: to.a,
    b: to.b,
    offsetMm,
  });
  if (!placed) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
  const parallel = linesParallel(from.a, from.b, to.a, to.b);
  const record: SketchAlignRecord = !parallel
    ? { kind: 'move' }
    : Math.abs(offsetMm) < 1e-6
      ? {
          kind: 'coincident-pair',
          pairs: [
            [from.aId, to.id],
            [from.bId, to.id],
          ],
        }
      : { kind: 'distance', entityIds: [from.id, to.id], value: Math.abs(offsetMm) };
  const summary = parallel ? 'Edge to edge.' : 'Moved once. These edges are not parallel.';
  return {
    ok: true,
    anchor: null,
    showAnchors: false,
    summary,
    pointMoves: [
      movePoint(sketch, from.aId, add(from.a, placed.delta)),
      movePoint(sketch, from.bId, add(from.b, placed.delta)),
    ],
    ghostCircle: null,
    ghostSegment: { a: add(from.a, placed.delta), b: add(from.b, placed.delta) },
    guideFrom: mid,
    guideTo: placed.newCenter,
    record,
  };
}

function rejectPair(from: SketchEntity, to: SketchEntity): string {
  if (from.kind === 'circle' || from.kind === 'arc') return SKETCH_ALIGN_HINTS.edge;
  return to.kind === 'line' ? SKETCH_ALIGN_HINTS.cant : SKETCH_ALIGN_HINTS.cant;
}

/** Plans a sketch align. The first entity moves; a face edge or other sketch entity stays fixed. */
export function planSketchAlign(input: {
  readonly sketch: SketchNode;
  readonly fromId: NodeId;
  readonly toId: NodeId;
  readonly anchor: SketchAlignAnchor | 'auto';
  readonly offsetMm: number;
}): SketchAlignPlan {
  const from = input.sketch.entities[input.fromId];
  const to = input.sketch.entities[input.toId];
  if (!from || !to || from.id === to.id) return { ok: false, hint: SKETCH_ALIGN_HINTS.second };
  if (from.reference === true) return { ok: false, hint: SKETCH_ALIGN_HINTS.fixed };
  if (from.kind === 'point') return planPoint(input.sketch, from.id, to, input.offsetMm);
  if ((from.kind === 'circle' || from.kind === 'arc') && to.kind === 'line') {
    const circle = circleOf(input.sketch, from);
    const line = lineEnds(input.sketch, to);
    if (!circle || !line) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
    return planCircleToLine(input.sketch, circle, line, input.anchor, input.offsetMm);
  }
  if (from.kind === 'line' && to.kind === 'line') {
    const a = lineEnds(input.sketch, from);
    const b = lineEnds(input.sketch, to);
    if (!a || !b) return { ok: false, hint: SKETCH_ALIGN_HINTS.cant };
    return planLineToLine(input.sketch, a, b, input.offsetMm);
  }
  return { ok: false, hint: rejectPair(from, to) };
}
