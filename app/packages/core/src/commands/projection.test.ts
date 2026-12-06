import { describe, expect, it } from 'vitest';
import {
  addSketchEntitiesCommand,
  breakProjectionLinkCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  findBreakLinkTargets,
  getSketchNode,
  isFaceOutlineReference,
  isReferenceEntity,
  syncSketchProjectionsCommand,
  syncSketchReferencesCommand,
  type SketchEntity,
} from '../index';

const projectedFrom = { ref: { featureId: 'f-1', roleA: 'a', roleB: 'b' } };
const ENTITIES: readonly SketchEntity[] = [
  { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false, reference: true, projectedFrom },
  { id: 'p1', kind: 'point', xMm: 10, yMm: 0, construction: false, reference: true, projectedFrom },
  {
    id: 'l0',
    kind: 'line',
    startPointId: 'p0',
    endPointId: 'p1',
    construction: false,
    reference: true,
    projectedFrom,
  },
  { id: 'f0', kind: 'point', xMm: 3, yMm: 3, construction: false, reference: true },
];

function seeded() {
  const doc = createDocument();
  const store = createDocumentStore(doc);
  store.dispatch(createSketchCommand({ id: 'sk-1', planeId: findBasePlaneId(doc, 'XY') ?? '' }));
  store.dispatch(addSketchEntitiesCommand('sk-1', ENTITIES));
  return store;
}

describe('linked projections', () => {
  it('tells a face outline reference from a linked projection', () => {
    const [p0, , l0, f0] = ENTITIES;
    expect(isFaceOutlineReference(f0 as SketchEntity)).toBe(true);
    expect(isFaceOutlineReference(p0 as SketchEntity)).toBe(false);
    expect(isFaceOutlineReference(l0 as SketchEntity)).toBe(false);
  });

  it('moves linked points and flips the fixed-copy flag in one command', () => {
    const store = seeded();
    store.dispatch(
      syncSketchProjectionsCommand(
        'sk-1',
        [{ pointId: 'p1', xMm: 12, yMm: 4 }],
        [{ entityId: 'l0', stale: true }],
      ),
    );
    const sketch = getSketchNode(store.getDocument(), 'sk-1');
    expect(sketch?.entities['p1']).toMatchObject({ xMm: 12, yMm: 4 });
    expect(sketch?.entities['l0']).toMatchObject({ projectedFrom: { stale: true } });
    store.undo();
    const undone = getSketchNode(store.getDocument(), 'sk-1');
    expect(undone?.entities['p1']).toMatchObject({ xMm: 10, yMm: 0 });
  });

  it('keeps linked projections when the face outline references are synced', () => {
    const store = seeded();
    store.dispatch(syncSketchReferencesCommand('sk-1', [], []));
    const sketch = getSketchNode(store.getDocument(), 'sk-1');
    expect(sketch?.entities['l0']).toBeDefined();
    expect(sketch?.entities['p0']).toBeDefined();
    expect(sketch?.entities['f0']).toBeUndefined();
  });

  it('breaks a linked line and its two points only, and round-trips through undo and redo', () => {
    const projectedFrom2 = { ref: { featureId: 'f-2', roleA: 'c', roleB: 'd' } };
    const store = seeded();
    store.dispatch(
      addSketchEntitiesCommand('sk-1', [
        {
          id: 'p2',
          kind: 'point',
          xMm: 0,
          yMm: 5,
          construction: false,
          reference: true,
          projectedFrom: projectedFrom2,
        },
        {
          id: 'p3',
          kind: 'point',
          xMm: 10,
          yMm: 5,
          construction: false,
          reference: true,
          projectedFrom: projectedFrom2,
        },
        {
          id: 'l1',
          kind: 'line',
          startPointId: 'p2',
          endPointId: 'p3',
          construction: false,
          reference: true,
          projectedFrom: projectedFrom2,
        },
        { id: 'u0', kind: 'point', xMm: 1, yMm: 1, construction: false },
        { id: 'u1', kind: 'point', xMm: 2, yMm: 2, construction: false },
        { id: 'ul', kind: 'line', startPointId: 'u0', endPointId: 'u1', construction: false },
      ]),
    );

    expect(store.dispatch(breakProjectionLinkCommand('sk-1', ['l0']))).toBe(true);
    const broken = getSketchNode(store.getDocument(), 'sk-1');
    for (const id of ['l0', 'p0', 'p1']) {
      const ent = broken?.entities[id];
      expect(isReferenceEntity(ent)).toBe(false);
      expect(ent && 'projectedFrom' in ent ? ent.projectedFrom : undefined).toBeUndefined();
      expect(ent && 'reference' in ent ? ent.reference : undefined).toBeUndefined();
    }
    expect(isReferenceEntity(broken?.entities['l1'])).toBe(true);
    expect(isReferenceEntity(broken?.entities['p2'])).toBe(true);
    expect(isReferenceEntity(broken?.entities['f0'])).toBe(true);

    expect(store.undo()).toBe('document');
    const undone = getSketchNode(store.getDocument(), 'sk-1');
    expect(isReferenceEntity(undone?.entities['l0'])).toBe(true);
    expect(undone?.entities['l0']).toMatchObject({ projectedFrom });
    expect(undone?.entities['p0']).toMatchObject({ projectedFrom });
    expect(undone?.entities['p1']).toMatchObject({ projectedFrom });

    expect(store.redo()).toBe('document');
    const redone = getSketchNode(store.getDocument(), 'sk-1');
    expect(isReferenceEntity(redone?.entities['l0'])).toBe(false);
  });

  it('breaks a stale linked line and counts a selected endpoint of a linked line', () => {
    const store = seeded();
    store.dispatch(syncSketchProjectionsCommand('sk-1', [], [{ entityId: 'l0', stale: true }]));
    const sketchBefore = getSketchNode(store.getDocument(), 'sk-1');
    expect(sketchBefore && findBreakLinkTargets(sketchBefore, ['p0'])).toEqual({
      lineIds: ['l0'],
      pointIds: ['p0', 'p1'],
    });

    expect(store.dispatch(breakProjectionLinkCommand('sk-1', ['p0']))).toBe(true);
    const broken = getSketchNode(store.getDocument(), 'sk-1');
    expect(isReferenceEntity(broken?.entities['l0'])).toBe(false);
    expect(isReferenceEntity(broken?.entities['p0'])).toBe(false);
    expect(isReferenceEntity(broken?.entities['p1'])).toBe(false);

    expect(store.undo()).toBe('document');
    const restored = getSketchNode(store.getDocument(), 'sk-1');
    expect(restored?.entities['l0']).toMatchObject({
      reference: true,
      projectedFrom: { stale: true },
    });
  });

  it('is a no-op when no linked entity is selected', () => {
    const store = seeded();
    store.dispatch(
      addSketchEntitiesCommand('sk-1', [
        { id: 'u0', kind: 'point', xMm: 1, yMm: 1, construction: false },
        { id: 'u1', kind: 'point', xMm: 2, yMm: 2, construction: false },
        { id: 'ul', kind: 'line', startPointId: 'u0', endPointId: 'u1', construction: false },
      ]),
    );
    const depthBefore = store.getHistorySnapshot().undoDepth;
    expect(store.dispatch(breakProjectionLinkCommand('sk-1', ['ul', 'f0']))).toBe(false);
    expect(store.dispatch(breakProjectionLinkCommand('sk-1', []))).toBe(false);
    expect(store.getHistorySnapshot().undoDepth).toBe(depthBefore);
  });
});
