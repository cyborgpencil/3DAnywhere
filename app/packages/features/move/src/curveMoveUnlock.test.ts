import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type DocumentStore,
  type IdGenerator,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_MOVE_SELECTION, applyMoveDelta, type MoveEnv } from './index';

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

function tangentSketch(): { readonly store: DocumentStore; readonly env: MoveEnv } {
  const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('d') }));
  const xyId = findBasePlaneId(store.getDocument(), 'XY');
  if (!xyId) throw new Error('missing XY plane');
  store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId }));
  const add = (entity: Parameters<typeof addSketchEntityCommand>[1]): void => {
    store.dispatch(addSketchEntityCommand('sk', entity));
  };
  add({ id: 'c', kind: 'point', xMm: 0, yMm: 5, construction: false });
  add({ id: 'cir', kind: 'circle', centerPointId: 'c', diameterMm: 10, construction: false });
  add({ id: 'e0', kind: 'point', xMm: -20, yMm: 0, construction: false });
  add({ id: 'e1', kind: 'point', xMm: 20, yMm: 0, construction: false });
  add({ id: 'edge', kind: 'line', startPointId: 'e0', endPointId: 'e1', construction: false });
  store.dispatch(
    addSketchConstraintCommand('sk', { id: 'tan', kind: 'tangent', entityIds: ['cir', 'edge'] }),
  );
  store.dispatch(
    addSketchDimensionCommand('sk', {
      id: 'dia',
      kind: 'diameter',
      entityIds: ['cir'],
      value: 10,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    }),
  );
  return { store, env: { store, solver, nextId: seqIds('m') } };
}

describe('drawn circle Move unlocks position constraints', () => {
  it('moves a circle off a tangent, removes it, and restores both on undo', () => {
    const { store, env } = tangentSketch();
    const circle = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir'] } },
      { x: 0, y: 10, z: 0 },
      env,
    );
    expect(circle).toMatchObject({ ok: true, note: 'Tangent to Line 1 removed' });
    const moved = store.getDocument().nodes['sk'];
    if (moved?.kind !== 'sketch') throw new Error('no sketch');
    expect(moved.entities['c']).toMatchObject({ xMm: 0, yMm: 15 });
    expect(moved.entities['cir']).toMatchObject({ diameterMm: 10 });
    expect(moved.entities['e0']).toMatchObject({ xMm: -20, yMm: 0 });
    expect(moved.entities['e1']).toMatchObject({ xMm: 20, yMm: 0 });
    expect(moved.constraints['tan']).toBeUndefined();
    expect(moved.dimensions['dia']?.kind).toBe('diameter');
    expect(store.undo()).toBe('document');
    const restored = store.getDocument().nodes['sk'];
    if (restored?.kind !== 'sketch') throw new Error('no sketch');
    expect(restored.entities['c']).toMatchObject({ xMm: 0, yMm: 5 });
    expect(restored.constraints['tan']?.kind).toBe('tangent');
    expect(restored.entities['cir']).toMatchObject({ diameterMm: 10 });
  });

  it('keeps a tangent when the circle slides along the edge', () => {
    const { store, env } = tangentSketch();
    const circle = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir'] } },
      { x: 6, y: 0, z: 0 },
      env,
    );
    expect(circle.ok).toBe(true);
    if (!circle.ok) return;
    expect(circle.note).toBeUndefined();
    const moved = store.getDocument().nodes['sk'];
    if (moved?.kind !== 'sketch') throw new Error('no sketch');
    expect(moved.entities['c']).toMatchObject({ xMm: 6, yMm: 5 });
    expect(moved.constraints['tan']?.kind).toBe('tangent');
    expect(moved.entities['e0']).toMatchObject({ xMm: -20, yMm: 0 });
  });
});
