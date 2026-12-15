import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type SketchNode,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
  buildUnlockMoveBlockersCommands,
  findMoveAnchoringBlockerIds,
  previewMove,
  type MoveEnv,
} from './index';

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

function sketchOf(
  doc: ReturnType<ReturnType<typeof createDocumentStore>['getDocument']>,
  id: string,
): SketchNode {
  const node = doc.nodes[id];
  if (node?.kind !== 'sketch') throw new Error(`missing sketch ${id}`);
  return node;
}

function pointOf(
  doc: ReturnType<ReturnType<typeof createDocumentStore>['getDocument']>,
  skId: string,
  ptId: string,
) {
  const ent = sketchOf(doc, skId).entities[ptId];
  if (ent?.kind !== 'point') throw new Error(`missing point ${ptId}`);
  return { x: ent.xMm, y: ent.yMm };
}

describe('entityMove anchoring blockers and unlock helper', () => {
  it('finds anchoring blockers and builds a single undoable unlock batch for locked X/Y dims and fix', () => {
    let seq = 0;
    const nextId = () => `id-${String((seq += 1))}`;
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('missing XY');
    const env: MoveEnv = { store, solver, nextId };

    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId }));
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'pt',
        kind: 'point',
        xMm: 12,
        yMm: 8,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cen',
        kind: 'point',
        xMm: 30,
        yMm: 30,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'cen',
        diameterMm: 10,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'dx',
        kind: 'distance-x',
        entityIds: ['pt'],
        value: 12,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'dy',
        kind: 'distance-y',
        entityIds: ['pt'],
        value: 8,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    store.dispatch(
      addSketchConstraintCommand('sk', { id: 'fix-pt', kind: 'fix', entityIds: ['pt'] }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'cen-x',
        kind: 'distance-x',
        entityIds: ['cen'],
        value: 30,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );

    const skBefore = sketchOf(store.getDocument(), 'sk');
    expect(findMoveAnchoringBlockerIds(skBefore, ['cir'])).toEqual([]);
    const blockers = findMoveAnchoringBlockerIds(skBefore, ['pt']);
    expect(blockers).toEqual(['dx', 'dy', 'fix-pt']);

    const sel = { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['pt'] } };
    const blocked = previewMove(sel, { x: 0, y: -10, z: 0 }, env);
    expect(blocked.ok).toBe(false);

    const unlockCmds = buildUnlockMoveBlockersCommands(skBefore, [
      'dx',
      'dy',
      'dx',
      'fix-pt',
      'missing-id',
    ]);
    expect(unlockCmds).toHaveLength(3);
    store.dispatchBatch('Unlock move constraints', unlockCmds);

    const skUnlocked = sketchOf(store.getDocument(), 'sk');
    expect(skUnlocked.dimensions['dx']?.locked).toBe(false);
    expect(skUnlocked.dimensions['dy']?.locked).toBe(false);
    expect(skUnlocked.constraints['fix-pt']).toBeUndefined();
    expect(findMoveAnchoringBlockerIds(skUnlocked, ['pt'])).toEqual([]);

    const moved = applyMoveDelta(sel, { x: 0, y: -10, z: 0 }, env);
    expect(moved.ok).toBe(true);
    expect(pointOf(store.getDocument(), 'sk', 'pt')).toEqual({ x: 12, y: -2 });

    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    const skReverted = sketchOf(store.getDocument(), 'sk');
    expect(skReverted.dimensions['dx']?.locked).toBe(true);
    expect(skReverted.dimensions['dy']?.locked).toBe(true);
    expect(skReverted.constraints['fix-pt']?.kind).toBe('fix');
  });
});
