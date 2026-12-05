import type { NodeId, Vec2Mm } from '@3da/core';
import { distanceMm } from '../geometry/primitives';
import { DRAG_REACH_TOL_MM } from './dragBlockers';
import type { SketchSolveInput } from './types';

/**
 * The blocked-move check (`findFirstDragBlocker`) re-solves the sketch up to
 * MAX_BLOCKER_RESOLVES times; at 100+ entities that is over 30% of a 16.7 ms frame
 * (ARCHITECTURE.md section 19.3). It runs at most once per this interval while a drag stays blocked.
 */
export const BLOCKER_SEARCH_INTERVAL_MS = 50;

export type BlockerSearchThrottle = {
  /** Returns blocker ids for a drag that reached `reachedMm`, running `search` only when allowed. */
  readonly run: (
    input: SketchSolveInput,
    reachedMm: Vec2Mm,
    search: () => readonly NodeId[],
  ) => readonly NodeId[];
};

type CachedSearch = {
  readonly key: string;
  readonly targetMm: Vec2Mm;
  readonly atMs: number;
  readonly blockerIds: readonly NodeId[];
};

/** What the blocker answer depends on besides the target: the dragged point and the rules. */
function blockerKey(input: SketchSolveInput, pointId: NodeId): string {
  const parts: string[] = [pointId];
  for (const con of Object.values(input.constraints)) {
    parts.push(`c${con.id}:${con.kind}:${con.entityIds.join(',')}`);
  }
  for (const dim of Object.values(input.dimensions)) {
    const flags = `${dim.locked ? 'L' : ''}${dim.reference ? 'R' : ''}`;
    parts.push(`d${dim.id}:${flags}:${String(dim.value)}:${dim.entityIds.join(',')}`);
  }
  return parts.join('|');
}

/**
 * Latest-wins throttle for the blocked-move check. The search runs again only when the drag
 * target changed and at least `intervalMs` passed since the last search for the same point and
 * rules; otherwise the last blocker ids are reused. A drag that is not blocked returns [] at once.
 */
export function createBlockerSearchThrottle(
  now: () => number,
  intervalMs: number = BLOCKER_SEARCH_INTERVAL_MS,
): BlockerSearchThrottle {
  let cached: CachedSearch | null = null;
  return {
    run: (input, reachedMm, search) => {
      const dragTarget = input.dragTarget;
      if (!dragTarget || distanceMm(reachedMm, dragTarget.targetMm) <= DRAG_REACH_TOL_MM) {
        return [];
      }
      const key = blockerKey(input, dragTarget.pointId);
      const atMs = now();
      if (cached?.key === key) {
        const targetMoved = distanceMm(cached.targetMm, dragTarget.targetMm) > DRAG_REACH_TOL_MM;
        if (!targetMoved || atMs - cached.atMs < intervalMs) {
          return cached.blockerIds;
        }
      }
      const blockerIds = search();
      cached = { key, targetMm: dragTarget.targetMm, atMs, blockerIds };
      return blockerIds;
    },
  };
}
