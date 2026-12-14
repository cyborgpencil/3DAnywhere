import {
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type IdGenerator,
  type ProjectDocument,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
  type MoveEnv,
} from '../../../features/move/src/index';
import { getSketchKernelProfiles } from './buildKernelProfiles';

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

function centerX(sketchId: string, doc: ProjectDocument): number {
  const profile = getSketchKernelProfiles(doc, sketchId)[sketchId];
  if (!profile) throw new Error('no profile');
  return (profile.boundsMm.minX + profile.boundsMm.maxX) / 2;
}

describe('sketch Move writes the coordinates Extrude profiles read', () => {
  it('moves a circle center in the profile, names the Move, and undoes in one step', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('d') }));
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('missing XY');
    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId, name: 'Sketch 6' }));
    store.dispatch(
      addSketchEntityCommand('sk', { id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: 10,
        construction: false,
      }),
    );
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir'] } },
      { x: 20, y: 0, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const doc = store.getDocument();
    const sketch = doc.nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    expect(sketch.entities['c']).toMatchObject({ xMm: 20, yMm: 0 });
    expect(centerX('sk', doc)).toBeCloseTo(20, 5);
    const comp = doc.nodes[doc.activeComponentId];
    const move =
      comp?.kind === 'component' ? comp.features.find((f) => f.kind === 'move') : undefined;
    expect(move?.name).toContain('Circle 1');
    expect(store.undo()).toBe('document');
    const restored = store.getDocument().nodes['sk'];
    if (restored?.kind !== 'sketch') throw new Error('no sketch');
    expect(restored.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
    expect(centerX('sk', store.getDocument())).toBeCloseTo(0, 5);
  });

  it('moves a selected circle and arc together and undoes both in one step', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('a') }));
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('missing XY');
    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId }));
    const add = (entity: Parameters<typeof addSketchEntityCommand>[1]): void => {
      store.dispatch(addSketchEntityCommand('sk', entity));
    };
    add({ id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false });
    add({ id: 'cir', kind: 'circle', centerPointId: 'c', diameterMm: 10, construction: false });
    add({ id: 'a0', kind: 'point', xMm: 20, yMm: 0, construction: false });
    add({ id: 'a1', kind: 'point', xMm: 24, yMm: 4, construction: false });
    add({ id: 'a2', kind: 'point', xMm: 28, yMm: 0, construction: false });
    add({
      id: 'arc1',
      kind: 'arc',
      startPointId: 'a0',
      midPointId: 'a1',
      endPointId: 'a2',
      construction: false,
    });
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir', 'arc1'] } },
      { x: 5, y: 3, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const sketch = store.getDocument().nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    expect(sketch.entities['c']).toMatchObject({ xMm: 5, yMm: 3 });
    expect(sketch.entities['cir']).toMatchObject({ diameterMm: 10 });
    expect(sketch.entities['a0']).toMatchObject({ xMm: 25, yMm: 3 });
    expect(sketch.entities['a1']).toMatchObject({ xMm: 29, yMm: 7 });
    expect(sketch.entities['a2']).toMatchObject({ xMm: 33, yMm: 3 });
    expect(store.undo()).toBe('document');
    const back = store.getDocument().nodes['sk'];
    if (back?.kind !== 'sketch') throw new Error('no sketch');
    expect(back.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
    expect(back.entities['a1']).toMatchObject({ xMm: 24, yMm: 4 });
  });

  it('writes a face-bound sketch move into point coordinates the profile uses', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('f') }));
    const parentId = store.getDocument().activeComponentId;
    store.dispatch(
      addNodeCommand({
        id: 'face-pl',
        kind: 'plane',
        name: 'Face plane',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'face', featureId: 'bracket', role: 'cap:end' },
      }),
    );
    store.dispatch(createSketchCommand({ id: 'sk', planeId: 'face-pl', name: 'Sketch 6' }));
    store.dispatch(
      addSketchEntityCommand('sk', { id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: 10,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'ref',
        kind: 'point',
        xMm: 4,
        yMm: 4,
        construction: false,
        reference: true,
      }),
    );
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, sketches: ['sk'] },
      { x: 15, y: 0, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const doc = store.getDocument();
    const plane = doc.nodes['face-pl'];
    const sketch = doc.nodes['sk'];
    if (plane?.kind !== 'plane' || sketch?.kind !== 'sketch') throw new Error('missing');
    expect(plane.originMm).toEqual({ x: 0, y: 0, z: 10 });
    expect(sketch.entities['c']).toMatchObject({ xMm: 15, yMm: 0 });
    expect(sketch.entities['ref']).toMatchObject({ xMm: 4, yMm: 4 });
    expect(centerX('sk', doc)).toBeCloseTo(15, 5);
    expect(store.undo()).toBe('document');
    const back = store.getDocument().nodes['sk'];
    if (back?.kind !== 'sketch') throw new Error('no sketch');
    expect(back.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
  });
});
