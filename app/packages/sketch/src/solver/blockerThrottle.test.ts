import type { SketchDimension, SketchEntity } from '@3da/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BLOCKER_SEARCH_INTERVAL_MS, createBlockerSearchThrottle } from './blockerThrottle';
import { initPlanegcsSolver } from './planegcsSolver';
import type { PlanegcsSketchSolver, SketchSolveInput } from './types';

function lockedNodeInput(target: { x: number; y: number }, dyValue = 25): SketchSolveInput {
  const p0: SketchEntity = { id: 'p0', kind: 'point', xMm: 10, yMm: 25, construction: false };
  const dim = (id: string, kind: SketchDimension['kind'], value: number): SketchDimension => ({
    id,
    kind,
    entityIds: ['p0'],
    value,
    locked: true,
    reference: false,
    labelOffsetMm: { x: 0, y: 0 },
  });
  return {
    entities: { p0 },
    constraints: {},
    dimensions: { dx: dim('dx', 'distance-x', 10), dy: dim('dy', 'distance-y', dyValue) },
    dragTarget: { pointId: 'p0', targetMm: target },
  };
}

const REACHED = { x: 10, y: 25 };

describe('blocked-move search throttle', () => {
  it('searches at most once per 50 ms and only when the target changed', () => {
    let clock = 0;
    let searches = 0;
    const throttle = createBlockerSearchThrottle(() => clock);
    const search = (): readonly string[] => {
      searches += 1;
      return [`run${String(searches)}`];
    };
    expect(throttle.run(lockedNodeInput({ x: 20, y: 25 }), REACHED, search)).toEqual(['run1']);
    clock = 16.7; // next frame, target moved, too soon: reuse
    expect(throttle.run(lockedNodeInput({ x: 21, y: 25 }), REACHED, search)).toEqual(['run1']);
    clock = 33.4;
    expect(throttle.run(lockedNodeInput({ x: 22, y: 25 }), REACHED, search)).toEqual(['run1']);
    clock = BLOCKER_SEARCH_INTERVAL_MS; // interval passed and target moved: search again
    expect(throttle.run(lockedNodeInput({ x: 23, y: 25 }), REACHED, search)).toEqual(['run2']);
    clock = 500; // long pause but the same target: no new search
    expect(throttle.run(lockedNodeInput({ x: 23, y: 25 }), REACHED, search)).toEqual(['run2']);
    expect(searches).toBe(2);
  });

  it('returns [] at once when the drag is not blocked and searches again when the rules change', () => {
    let clock = 0;
    let searches = 0;
    const throttle = createBlockerSearchThrottle(() => clock);
    const search = (): readonly string[] => {
      searches += 1;
      return ['dx'];
    };
    expect(throttle.run(lockedNodeInput({ x: 20, y: 25 }), REACHED, search)).toEqual(['dx']);
    clock = 5;
    expect(throttle.run(lockedNodeInput({ x: 10, y: 25 }), REACHED, search)).toEqual([]);
    clock = 10; // a dimension value changed: different rules, search at once
    expect(throttle.run(lockedNodeInput({ x: 20, y: 25 }, 30), REACHED, search)).toEqual(['dx']);
    expect(searches).toBe(2);
  });
});

describe('planegcs solver with a throttled blocked-move check (real WASM)', () => {
  let clock = 0;
  let solver: PlanegcsSketchSolver;

  beforeAll(async () => {
    solver = await initPlanegcsSolver({ useDefaultLocateFile: true, now: () => clock });
  });

  afterAll(() => {
    solver.dispose();
  });

  it('reuses blocker ids between live moves and keeps exact solves exact', () => {
    const live = (x: number, y: number): SketchSolveInput => ({
      ...lockedNodeInput({ x, y }),
      throttleBlockerSearch: true,
    });
    expect(solver.solve(live(35, 40)).blockerIds).toEqual(['dx', 'dy']);
    clock += 10; // within 50 ms: the diagonal answer is reused for the next live move
    expect(solver.solve(live(35, 25)).blockerIds).toEqual(['dx', 'dy']);
    // An exact solve (drag end) is never throttled.
    expect(solver.solve(lockedNodeInput({ x: 35, y: 25 })).blockerIds).toEqual(['dx']);
    clock += BLOCKER_SEARCH_INTERVAL_MS;
    expect(solver.solve(live(36, 25)).blockerIds).toEqual(['dx']);
    // The solve itself is never throttled: reachedMm is always fresh.
    expect(solver.solve(live(37, 25)).reachedMm).toEqual(REACHED);
  });
});
