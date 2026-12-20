import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
  type IdGenerator,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
  applyMoveEdit,
  describeMoveSelection,
  planSolidMove,
  type MoveEnv,
} from './index';

function seqIds(prefix: string): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${String(n)}`;
  };
}

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

describe('move on imported bodies', () => {
  it('accepts imported bodies (sourceFeatureId null) by bodyId or mesh: handle, respects lock, and still rejects unknown IDs', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('d') }));
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const doc0 = store.getDocument();
    store.dispatch(
      addNodeCommand({
        id: 'imp-stl',
        kind: 'body',
        name: 'Bracket Mesh',
        parentId: doc0.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    );
    store.dispatch(
      addNodeCommand({
        id: 'imp-locked',
        kind: 'body',
        name: 'Locked Import',
        parentId: doc0.activeComponentId,
        visible: true,
        locked: true,
        sourceFeatureId: null,
      }),
    );

    const plan = planSolidMove(store.getDocument(), ['mesh:imp-stl'], { x: -8, y: 0, z: 0 });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.step.targetIds).toEqual(['imp-stl']);
      expect(plan.step.description).toBe('Bracket Mesh');
    }

    const locked = planSolidMove(store.getDocument(), ['imp-locked'], { x: 1, y: 0, z: 0 });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.reason).toBe('locked');

    const missing = planSolidMove(store.getDocument(), ['no-such-body'], { x: 1, y: 0, z: 0 });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.reason).toBe('missing');
      expect(missing.message).toBe('That solid is no longer in the model.');
    }

    expect(
      describeMoveSelection(store.getDocument(), {
        ...EMPTY_MOVE_SELECTION,
        solids: ['mesh:imp-stl'],
      }),
    ).toBe('Bracket Mesh');

    const applied = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, solids: ['mesh:imp-stl'] },
      { x: -8, y: 0, z: 0 },
      env,
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) throw new Error(applied.message);
    const moveId = applied.featureIds[0];
    if (!moveId) throw new Error('missing move feature id');
    const edited = applyMoveEdit(moveId, { x: -12, y: 4, z: 0 }, env);
    expect(edited.ok).toBe(true);
    const comp = getComponentNode(store.getDocument(), doc0.activeComponentId);
    const row = comp?.features.find((f) => f.id === moveId);
    expect(row?.kind).toBe('move');
    if (row?.kind === 'move') {
      expect(row.targetIds).toEqual(['imp-stl']);
      expect(row.deltaMm).toEqual({ x: -12, y: 4, z: 0 });
    }
  });
});
