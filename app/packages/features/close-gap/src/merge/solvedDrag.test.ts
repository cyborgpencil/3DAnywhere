import {
  addSketchEntityCommand,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import {
  SketchSolveSupersededError,
  createFakeSolver,
  type AsyncSketchSolver,
  type SketchSolveInput,
  type SketchSolveResult,
  type SketchSolver,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { createIdleNodeController } from './idleController';
import { evaluateIdleDrag } from './solvedDrag';

const NO_MODS: InputModifiers = { shift: false, alt: false, ctrl: false, meta: false };

const SKETCH: SketchNode = {
  id: 'sk-1',
  kind: 'sketch',
  name: 'Sketch 1',
  parentId: 'comp-1',
  visible: true,
  locked: false,
  planeId: 'pl-xy',
  entities: { p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false } },
  constraints: {},
  dimensions: {},
};

function spySolver(): { readonly solver: SketchSolver; readonly inputs: SketchSolveInput[] } {
  const inner = createFakeSolver();
  const inputs: SketchSolveInput[] = [];
  return {
    inputs,
    solver: {
      solve: (input) => {
        inputs.push(input);
        return inner.solve(input);
      },
    },
  };
}

describe('idle drag blocked-move check mode', () => {
  it('throttles the blocked-move check on live moves only; drag end stays exact', () => {
    const snap = { positionMm: { x: 5, y: 0 }, kind: 'none' as const };
    const liveSpy = spySolver();
    evaluateIdleDrag(SKETCH, 'p0', snap, liveSpy.solver, true);
    expect(liveSpy.inputs.map((input) => input.throttleBlockerSearch)).toEqual([true]);

    const endSpy = spySolver();
    evaluateIdleDrag(SKETCH, 'p0', snap, endSpy.solver);
    expect(endSpy.inputs.map((input) => input.throttleBlockerSearch)).toEqual([undefined]);
  });

  it('routes live dragMove through worker AsyncSketchSolver and discards superseded/cancelled completions', async () => {
    const store = createDocumentStore();
    const doc = store.getDocument();
    const planeId = findBasePlaneId(doc, 'XY');
    const sketchCmd = createSketchCommand({ id: 'sk-1', planeId, name: 'Sketch 1' });
    store.dispatchBatch('Init sketch', [
      sketchCmd,
      setActiveSketchCommand('sk-1'),
      addSketchEntityCommand('sk-1', {
        id: 'p0',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
    ]);
    const skId = 'sk-1';

    const base = createFakeSolver();
    let syncSolveCount = 0;
    const countedSyncSolver: SketchSolver = {
      solve: (input) => {
        syncSolveCount += 1;
        return base.solve(input);
      },
    };
    let resolveSlow!: (res: SketchSolveResult) => void;
    let queuedCount = 0;
    const laneLog: string[] = [];
    let cancelCount = 0;

    const asyncSolver: AsyncSketchSolver = {
      ready: Promise.resolve(),
      isReady: () => true,
      getBackend: () => 'worker',
      solveAsync: (input, opts) => {
        laneLog.push(opts?.lane ?? 'commit');
        queuedCount += 1;
        if (queuedCount === 2) {
          return new Promise<SketchSolveResult>((resolve) => {
            resolveSlow = resolve;
          });
        }
        return Promise.resolve(base.solve(input));
      },
      cancelPendingDrag: () => {
        cancelCount += 1;
      },
      dispose: () => {},
    };

    const ctrl = createIdleNodeController({
      store,
      projectToSketch: (pt) => pt,
      snap: (pt) => ({ positionMm: pt, kind: 'none' }),
      getViewScalePxPerMm: () => 1,
      solver: countedSyncSolver,
      asyncSolver,
      frameScheduler: {
        requestFrame: (cb) => {
          cb();
          return 1;
        },
        cancelFrame: () => {},
      },
    });

    ctrl.handleInput({ kind: 'tap', position: { x: 0, y: 0 }, modifiers: NO_MODS, timestampMs: 1 });
    ctrl.handleInput({
      kind: 'dragStart',
      start: { x: 0, y: 0 },
      position: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    ctrl.handleInput({
      kind: 'dragMove',
      start: { x: 0, y: 0 },
      position: { x: 12, y: 4 },
      delta: { x: 12, y: 4 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    // Cancel before the in-flight worker solve settles: stale result must not revive dragState.
    ctrl.handleInput({
      kind: 'dragCancel',
      start: { x: 0, y: 0 },
      position: { x: 12, y: 4 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    resolveSlow(
      base.solve({
        entities: getSketchNode(store.getDocument(), skId)?.entities ?? {},
        constraints: {},
        dimensions: {},
        dragTarget: { pointId: 'p0', targetMm: { x: 12, y: 4 } },
      }),
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(laneLog).toEqual(['drag', 'drag']);
    expect(syncSolveCount).toBe(0);
    expect(cancelCount).toBeGreaterThanOrEqual(3);
    expect(ctrl.getSnapshot().dragState).toBeNull();

    // Verify SketchSolveSupersededError rejection path falls back gracefully or ignores stale frame.
    const rejectAsyncSolver: AsyncSketchSolver = {
      ready: Promise.resolve(),
      isReady: () => true,
      getBackend: () => 'worker',
      solveAsync: () => Promise.reject(new SketchSolveSupersededError()),
      cancelPendingDrag: () => {},
      dispose: () => {},
    };
    const ctrl2 = createIdleNodeController({
      store,
      projectToSketch: (pt) => pt,
      snap: (pt) => ({ positionMm: pt, kind: 'none' }),
      getViewScalePxPerMm: () => 1,
      solver: base,
      asyncSolver: rejectAsyncSolver,
      frameScheduler: {
        requestFrame: (cb) => {
          cb();
          return 1;
        },
        cancelFrame: () => {},
      },
    });
    ctrl2.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    ctrl2.handleInput({
      kind: 'dragStart',
      start: { x: 0, y: 0 },
      position: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    ctrl2.handleInput({
      kind: 'dragMove',
      start: { x: 0, y: 0 },
      position: { x: 5, y: 5 },
      delta: { x: 5, y: 5 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    await Promise.resolve();
    expect(ctrl2.getSnapshot().dragState?.pointId).toBe('p0');
  });
});
