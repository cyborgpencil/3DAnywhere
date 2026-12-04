import type { NodeId, SketchConstraint, SketchDimension, SketchEntity, Vec2Mm } from '@3da/core';
import { roundCoordMm } from '../geometry/primitives';
import { findFirstDragBlocker } from './dragBlockers';
import type { SketchSolveInput } from './types';

function collectFixedPoints(
  constraints: Readonly<Record<NodeId, SketchConstraint>>,
  entities: Readonly<Record<NodeId, SketchEntity>>,
): ReadonlySet<NodeId> {
  const fixed = new Set<NodeId>();
  const addRefEntity = (ent: SketchEntity): void => {
    if (ent.kind === 'point') fixed.add(ent.id);
    else if (ent.kind === 'line') {
      fixed.add(ent.startPointId);
      fixed.add(ent.endPointId);
    } else if (ent.kind === 'circle') {
      fixed.add(ent.centerPointId);
    } else if (ent.kind === 'arc') {
      fixed.add(ent.startPointId);
      fixed.add(ent.endPointId);
    }
  };
  for (const ent of Object.values(entities)) {
    if (ent.reference === true) addRefEntity(ent);
  }
  for (const c of Object.values(constraints)) {
    if (c.kind !== 'fix') continue;
    for (const id of c.entityIds) {
      const ent = entities[id];
      if (ent) addRefEntity(ent);
    }
  }
  return fixed;
}

function resolvePointPair(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  entityIds: readonly NodeId[],
): readonly [NodeId, NodeId] | null {
  const firstId = entityIds[0];
  if (entityIds.length === 1 && firstId !== undefined) {
    const ent = entities[firstId];
    return ent?.kind === 'line' ? [ent.startPointId, ent.endPointId] : null;
  }
  const secondId = entityIds[1];
  if (
    entityIds.length >= 2 &&
    firstId !== undefined &&
    secondId !== undefined &&
    entities[firstId]?.kind === 'point' &&
    entities[secondId]?.kind === 'point'
  ) {
    return [firstId, secondId];
  }
  return null;
}

function projectAxisOrCoincident(
  kind: 'coincident' | 'horizontal' | 'vertical',
  aId: NodeId,
  bId: NodeId,
  positions: Record<NodeId, Vec2Mm>,
  fixed: ReadonlySet<NodeId>,
  draggedId: NodeId,
): void {
  const a = positions[aId];
  const b = positions[bId];
  if (!a || !b) return;
  const aFixed = fixed.has(aId);
  const bFixed = fixed.has(bId);
  const preferA = !bFixed && (aFixed || aId === draggedId);
  const preferB = !aFixed && (bFixed || bId === draggedId);
  const pickFromA = preferA || !preferB;

  if (kind === 'coincident') {
    if (pickFromA && !bFixed) positions[bId] = { x: a.x, y: a.y };
    else if (!aFixed) positions[aId] = { x: b.x, y: b.y };
    return;
  }
  if (kind === 'horizontal') {
    if (pickFromA && !bFixed) positions[bId] = { x: b.x, y: a.y };
    else if (!aFixed) positions[aId] = { x: a.x, y: b.y };
    return;
  }
  if (pickFromA && !bFixed) positions[bId] = { x: a.x, y: b.y };
  else if (!aFixed) positions[aId] = { x: b.x, y: a.y };
}

function projectCoordDim(
  dim: SketchDimension,
  positions: Record<NodeId, Vec2Mm>,
  fixed: ReadonlySet<NodeId>,
  draggedId: NodeId,
): void {
  const e0 = dim.entityIds[0];
  const e1 = dim.entityIds[1];
  if (!e0) return;
  const p0 = positions[e0];
  if (!p0) return;
  const isX = dim.kind === 'distance-x';
  if (!e1) {
    if (!fixed.has(e0)) {
      positions[e0] = isX ? { x: dim.value, y: p0.y } : { x: p0.x, y: dim.value };
    }
    return;
  }
  const p1 = positions[e1];
  if (!p1) return;
  const prefer0 = !fixed.has(e1) && (fixed.has(e0) || e0 === draggedId);
  if (prefer0) {
    positions[e1] = isX ? { x: p0.x - dim.value, y: p1.y } : { x: p1.x, y: p0.y - dim.value };
  } else if (!fixed.has(e0)) {
    positions[e0] = isX ? { x: p1.x + dim.value, y: p0.y } : { x: p0.x, y: p1.y + dim.value };
  }
}

function projectLengthDim(
  dim: SketchDimension,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  positions: Record<NodeId, Vec2Mm>,
  fixed: ReadonlySet<NodeId>,
  draggedId: NodeId,
): void {
  const pair =
    dim.kind === 'length'
      ? resolvePointPair(entities, dim.entityIds)
      : dim.kind === 'distance' && dim.entityIds.length >= 2
        ? resolvePointPair(entities, dim.entityIds)
        : null;
  if (!pair) return;
  const [aId, bId] = pair;
  const a = positions[aId];
  const b = positions[bId];
  if (!a || !b) return;
  const aAnchored = fixed.has(aId) || (bId === draggedId && !fixed.has(bId));
  const [anchorId, freeId] = aAnchored ? [aId, bId] : [bId, aId];
  if (fixed.has(freeId)) return;
  const anchor = positions[anchorId];
  const free = positions[freeId];
  if (!anchor || !free) return;
  const dx = free.x - anchor.x;
  const dy = free.y - anchor.y;
  const dist = Math.hypot(dx, dy);
  const scale = dist > 1e-9 ? dim.value / dist : 0;
  positions[freeId] =
    dist > 1e-9
      ? { x: anchor.x + dx * scale, y: anchor.y + dy * scale }
      : { x: anchor.x + dim.value, y: anchor.y };
}

function runRelaxationPass(
  input: SketchSolveInput,
  initial: Readonly<Record<NodeId, Vec2Mm>>,
  positions: Record<NodeId, Vec2Mm>,
  fixed: ReadonlySet<NodeId>,
  draggedId: NodeId,
  targetMm: Vec2Mm | null,
): void {
  if (targetMm && !fixed.has(draggedId)) {
    positions[draggedId] = { x: targetMm.x, y: targetMm.y };
  }
  for (const id of fixed) {
    const orig = initial[id];
    if (orig) positions[id] = { x: orig.x, y: orig.y };
  }
  for (const dim of Object.values(input.dimensions)) {
    if (!dim.locked || dim.reference) continue;
    if (dim.kind === 'distance-x' || dim.kind === 'distance-y') {
      projectCoordDim(dim, positions, fixed, draggedId);
    } else if (dim.kind === 'length' || dim.kind === 'distance') {
      projectLengthDim(dim, input.entities, positions, fixed, draggedId);
    }
  }
  for (const c of Object.values(input.constraints)) {
    if (c.kind === 'coincident' || c.kind === 'horizontal' || c.kind === 'vertical') {
      const pair = resolvePointPair(input.entities, c.entityIds);
      if (pair) {
        projectAxisOrCoincident(c.kind, pair[0], pair[1], positions, fixed, draggedId);
      }
    }
  }
}

function solveFakeDragPositions(
  input: SketchSolveInput,
  initial: Readonly<Record<NodeId, Vec2Mm>>,
  pointId: NodeId,
  targetMm: Vec2Mm,
): Record<NodeId, Vec2Mm> {
  const positions: Record<NodeId, Vec2Mm> = {};
  for (const [id, pt] of Object.entries(initial)) {
    positions[id] = { x: pt.x, y: pt.y };
  }
  const fixed = collectFixedPoints(input.constraints, input.entities);
  for (let i = 0; i < 8; i += 1) {
    runRelaxationPass(input, initial, positions, fixed, pointId, targetMm);
  }
  // Final hard-constraint polish without re-pulling the dragged point past locked constraints.
  for (let i = 0; i < 4; i += 1) {
    runRelaxationPass(input, initial, positions, fixed, pointId, null);
  }
  for (const [id, pt] of Object.entries(positions)) {
    positions[id] = { x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) };
  }
  return positions;
}

/** Solves a FakeSolver drag target and returns solved positions, reachedMm, and blockerIds. */
export function solveFakeDrag(
  input: SketchSolveInput,
  initial: Readonly<Record<NodeId, Vec2Mm>>,
): {
  readonly positions: Record<NodeId, Vec2Mm>;
  readonly reachedMm: Vec2Mm | undefined;
  readonly blockerIds: readonly NodeId[];
} {
  const dragTarget = input.dragTarget;
  if (!dragTarget || !initial[dragTarget.pointId]) {
    return { positions: { ...initial }, reachedMm: undefined, blockerIds: [] };
  }
  const positions = solveFakeDragPositions(input, initial, dragTarget.pointId, dragTarget.targetMm);
  const reachedMm = positions[dragTarget.pointId];
  if (!reachedMm) {
    return { positions, reachedMm: undefined, blockerIds: [] };
  }
  const blockerIds = findFirstDragBlocker(input, reachedMm, (candInput) => {
    const candPositions = solveFakeDragPositions(
      candInput,
      initial,
      dragTarget.pointId,
      dragTarget.targetMm,
    );
    return { ok: true, reachedMm: candPositions[dragTarget.pointId] };
  });
  return { positions, reachedMm, blockerIds };
}
