import { describe, expect, it } from 'vitest';
import {
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  isFaceOutlineReference,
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
});
