import type { NodeId, SketchEntity, Vec2Mm } from '@3da/core';
import { distanceMm } from '../geometry/primitives';
import type { SketchSolveInput } from './types';

export const DRAG_REACH_TOL_MM = 0.01;
export const MAX_BLOCKER_RESOLVES = 20;

export type BlockerCandidate = {
  readonly id: NodeId;
  readonly source: 'dimension' | 'constraint';
};

function isEntityIncidentToPoint(entity: SketchEntity, pointId: NodeId): boolean {
  if (entity.kind === 'line') {
    return entity.startPointId === pointId || entity.endPointId === pointId;
  }
  if (entity.kind === 'circle' || entity.kind === 'ellipse') {
    return entity.centerPointId === pointId;
  }
  if (entity.kind === 'arc') {
    return (
      entity.startPointId === pointId ||
      entity.endPointId === pointId ||
      entity.midPointId === pointId
    );
  }
  if (entity.kind === 'spline') {
    return entity.controlPointIds.includes(pointId);
  }
  return false;
}

function collectIncidentEntityIds(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  pointId: NodeId,
): ReadonlySet<NodeId> {
  const incident = new Set<NodeId>();
  for (const entity of Object.values(entities)) {
    if (isEntityIncidentToPoint(entity, pointId)) {
      incident.add(entity.id);
    }
  }
  return incident;
}

/** Collects locked dims and constraints ordered by likelihood of blocking a point drag. */
export function collectBlockerCandidates(
  input: SketchSolveInput,
  pointId: NodeId,
): readonly BlockerCandidate[] {
  const incidentIds = collectIncidentEntityIds(input.entities, pointId);
  const tier1: BlockerCandidate[] = [];
  const tier2: BlockerCandidate[] = [];
  const tier3: BlockerCandidate[] = [];
  const tier4: BlockerCandidate[] = [];
  const tier5: BlockerCandidate[] = [];
  const tier6: BlockerCandidate[] = [];

  for (const dim of Object.values(input.dimensions)) {
    if (!dim.locked || dim.reference) {
      continue;
    }
    const cand: BlockerCandidate = { id: dim.id, source: 'dimension' };
    if (dim.entityIds.includes(pointId)) {
      tier1.push(cand);
    } else if (dim.entityIds.some((id) => incidentIds.has(id))) {
      tier2.push(cand);
    } else {
      tier3.push(cand);
    }
  }

  for (const con of Object.values(input.constraints)) {
    const cand: BlockerCandidate = { id: con.id, source: 'constraint' };
    if (con.entityIds.includes(pointId)) {
      tier4.push(cand);
    } else if (con.entityIds.some((id) => incidentIds.has(id))) {
      tier5.push(cand);
    } else {
      tier6.push(cand);
    }
  }

  return [...tier1, ...tier2, ...tier3, ...tier4, ...tier5, ...tier6];
}

/** Returns a shallow input copy omitting one candidate dimension or constraint. */
export function omitBlockerCandidate(
  input: SketchSolveInput,
  candidate: BlockerCandidate,
): SketchSolveInput {
  if (candidate.source === 'dimension') {
    const nextDims = { ...input.dimensions };
    Reflect.deleteProperty(nextDims, candidate.id);
    return { ...input, dimensions: nextDims };
  }
  const nextCons = { ...input.constraints };
  Reflect.deleteProperty(nextCons, candidate.id);
  return { ...input, constraints: nextCons };
}

/** Finds a greedy minimal blocking set of dims/constraints whose removal lets the drag progress. */
export function findFirstDragBlocker(
  input: SketchSolveInput,
  reachedMm: Vec2Mm,
  solveOnce: (candInput: SketchSolveInput) => {
    readonly ok: boolean;
    readonly reachedMm: Vec2Mm | undefined;
  },
): readonly NodeId[] {
  const dragTarget = input.dragTarget;
  if (!dragTarget) {
    return [];
  }
  let currentError = distanceMm(reachedMm, dragTarget.targetMm);
  if (currentError <= DRAG_REACH_TOL_MM) {
    return [];
  }
  const candidates = collectBlockerCandidates(input, dragTarget.pointId);
  let currentInput = input;
  const found: NodeId[] = [];
  const foundSet = new Set<NodeId>();
  let resolvesUsed = 0;

  while (currentError > DRAG_REACH_TOL_MM && resolvesUsed < MAX_BLOCKER_RESOLVES) {
    let improved = false;
    for (const cand of candidates) {
      if (foundSet.has(cand.id)) continue;
      if (resolvesUsed >= MAX_BLOCKER_RESOLVES) break;
      resolvesUsed += 1;
      const nextInput = omitBlockerCandidate(currentInput, cand);
      const res = solveOnce(nextInput);
      if (!res.ok || !res.reachedMm) {
        continue;
      }
      const candError = distanceMm(res.reachedMm, dragTarget.targetMm);
      if (candError < currentError - DRAG_REACH_TOL_MM) {
        found.push(cand.id);
        foundSet.add(cand.id);
        currentInput = nextInput;
        currentError = candError;
        improved = true;
        break;
      }
    }
    if (!improved) {
      break;
    }
  }
  return found;
}
