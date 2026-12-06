import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  setActiveSketchCommand,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_MOVE_SELECTION } from '../../../features/move/src/index';
import * as moveFeature from './moveFeature';
import { computeMoveCardPreview } from './movePreviewState';
import type { MoveDraft } from './useMoveDraft';

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

function seqIds() {
  let n = 0;
  return () => `id-${String((n += 1))}`;
}

function seed() {
  const store = createDocumentStore(createDocument({ idGenerator: seqIds() }));
  const xyId = findBasePlaneId(store.getDocument(), 'XY');
  if (!xyId) throw new Error('missing XY');
  store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId, name: 'Sketch 1' }));
  for (const [id, xMm, yMm] of [
    ['p0', 0, 0],
    ['p1', 30, 0],
  ] as const) {
    store.dispatch(
      addSketchEntityCommand('sk', { id, kind: 'point', xMm, yMm, construction: false }),
    );
  }
  store.dispatch(
    addSketchEntityCommand('sk', {
      id: 'l0',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
    }),
  );
  return { store, xyId };
}

describe('computeMoveCardPreview', () => {
  it('disables apply on zero draft and returns live solved preview when non-zero', () => {
    const { store } = seed();
    const sel = { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['p0'] } };
    const zero: MoveDraft = { x: 0, y: 0, z: 0 };
    expect(
      computeMoveCardPreview(true, true, zero, sel, store, solver, seqIds(), moveFeature),
    ).toEqual({
      status: 'zero',
      canApply: false,
      preview: null,
      blockedHint: null,
      blockerIds: [],
    });

    const moved = computeMoveCardPreview(
      true,
      true,
      { x: 5, y: 2, z: 0 },
      sel,
      store,
      solver,
      seqIds(),
      moveFeature,
    );
    expect(moved.status).toBe('ready');
    expect(moved.canApply).toBe(true);
    expect(moved.blockedHint).toBeNull();
    expect(moved.preview?.entities?.positions.p0).toEqual({ x: 5, y: 2 });
  });

  it('surfaces describeBlockedMove hint and disables OK while blocked', () => {
    const { store, xyId } = seed();
    store.dispatch(
      addSketchConstraintCommand('sk', { id: 'fix-p0', kind: 'fix', entityIds: ['p0'] }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'dim-l0',
        kind: 'length',
        entityIds: ['l0'],
        value: 30,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    const sel = { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['p1'] } };
    const blocked = computeMoveCardPreview(
      true,
      true,
      { x: 10, y: 0, z: 0 },
      sel,
      store,
      solver,
      seqIds(),
      moveFeature,
    );
    expect(blocked.status).toBe('blocked');
    expect(blocked.canApply).toBe(false);
    expect(blocked.blockedHint).toContain('Blocked:');
    expect(blocked.blockerIds.length).toBeGreaterThan(0);

    store.dispatch(setActiveSketchCommand(null));
    const lockedPlane = computeMoveCardPreview(
      true,
      false,
      { x: 0, y: 0, z: 5 },
      { ...EMPTY_MOVE_SELECTION, planes: [xyId] },
      store,
      solver,
      seqIds(),
      moveFeature,
    );
    expect(lockedPlane.status).toBe('blocked');
    expect(lockedPlane.canApply).toBe(false);
    expect(lockedPlane.blockedHint).toContain('locked');
  });
});
