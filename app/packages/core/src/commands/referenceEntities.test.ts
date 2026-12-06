import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  buildCloneSketchEntitiesCommands,
  buildDeleteSketchEntitiesCommands,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  isReferenceEntity,
  mergeSketchPointsCommand,
  setEntityConstructionCommand,
  setSketchPlaneCommand,
  syncSketchReferencesCommand,
  type SketchLineEntity,
  type SketchPointEntity,
} from '../index';

function seedSketchWithRef() {
  const doc0 = createDocument();
  const xyId = findBasePlaneId(doc0, 'XY') ?? '';
  const store = createDocumentStore(doc0);
  store.dispatch(createSketchCommand({ id: 'sk-1', planeId: xyId }));
  const p1: SketchPointEntity = {
    id: 'rp-1',
    kind: 'point',
    xMm: 0,
    yMm: 0,
    construction: false,
    reference: true,
  };
  const p2: SketchPointEntity = {
    id: 'rp-2',
    kind: 'point',
    xMm: 20,
    yMm: 0,
    construction: false,
    reference: true,
  };
  const l1: SketchLineEntity = {
    id: 'rl-1',
    kind: 'line',
    startPointId: 'rp-1',
    endPointId: 'rp-2',
    construction: false,
    reference: true,
  };
  const u1: SketchPointEntity = { id: 'up-1', kind: 'point', xMm: 5, yMm: 5, construction: false };
  store.dispatchBatch('Seed entities', [
    addSketchEntityCommand('sk-1', p1),
    addSketchEntityCommand('sk-1', p2),
    addSketchEntityCommand('sk-1', l1),
    addSketchEntityCommand('sk-1', u1),
  ]);
  return { store, p1, p2, l1, u1 };
}

describe('reference sketch entities', () => {
  it('enforces lock on delete, construct, merge, and clone while allowing in-place sync', () => {
    const { store, p1, p2, l1 } = seedSketchWithRef();
    const doc = store.getDocument();
    const sk = getSketchNode(doc, 'sk-1');
    expect(isReferenceEntity(sk?.entities['rl-1'])).toBe(true);
    expect(isReferenceEntity(sk?.entities['up-1'])).toBe(false);

    // Delete refuses reference line and protected reference points, but keeps user point deletion working.
    expect(buildDeleteSketchEntitiesCommands(doc, 'sk-1', ['rl-1', 'rp-1'])).toHaveLength(0);
    const mixedDel = buildDeleteSketchEntitiesCommands(doc, 'sk-1', ['rl-1', 'up-1']);
    expect(mixedDel).toHaveLength(1);

    // Construct and merge refuse reference entities (0 patches -> dispatch returns false).
    expect(store.dispatch(setEntityConstructionCommand('sk-1', 'rl-1', true))).toBe(false);
    expect(store.dispatch(mergeSketchPointsCommand('sk-1', 'rp-1', 'up-1'))).toBe(false);

    // Clone skips reference entities.
    let seq = 0;
    const cloned = buildCloneSketchEntitiesCommands(
      doc,
      'sk-1',
      ['rl-1', 'up-1'],
      () => `cp-${String(++seq)}`,
      { x: 10, y: 10 },
    );
    expect(cloned.commands).toHaveLength(1);

    // Idempotent sync produces 0 patches; changed coordinates update in place with same IDs.
    expect(store.dispatch(syncSketchReferencesCommand('sk-1', [p1, p2], [l1]))).toBe(false);
    const movedP2: SketchPointEntity = { ...p2, xMm: 35 };
    expect(store.dispatch(syncSketchReferencesCommand('sk-1', [p1, movedP2], [l1]))).toBe(true);
    expect(getSketchNode(store.getDocument(), 'sk-1')?.entities['rp-2']).toMatchObject({
      xMm: 35,
      reference: true,
    });
  });

  it('setSketchPlaneCommand switches planeId while preserving 2D coordinates and undoes cleanly', () => {
    const { store } = seedSketchWithRef();
    const doc0 = store.getDocument();
    const xyId = findBasePlaneId(doc0, 'XY') ?? '';
    const xzId = findBasePlaneId(doc0, 'XZ') ?? '';
    expect(getSketchNode(doc0, 'sk-1')?.planeId).toBe(xyId);

    // No-op when already on XY.
    expect(store.dispatch(setSketchPlaneCommand('sk-1', xyId))).toBe(false);

    // Switch XY -> XZ: planeId updates, 2D coordinates stay intact.
    expect(store.dispatch(setSketchPlaneCommand('sk-1', xzId))).toBe(true);
    const switched = getSketchNode(store.getDocument(), 'sk-1');
    expect(switched?.planeId).toBe(xzId);
    expect(switched?.entities['up-1']).toMatchObject({ xMm: 5, yMm: 5 });

    // Undo / Redo round trip.
    expect(store.undo()).toBe('document');
    expect(getSketchNode(store.getDocument(), 'sk-1')?.planeId).toBe(xyId);
    expect(store.redo()).toBe('document');
    expect(getSketchNode(store.getDocument(), 'sk-1')?.planeId).toBe(xzId);

    expect(() => store.dispatch(setSketchPlaneCommand('sk-1', 'missing-plane'))).toThrow();
  });
});
