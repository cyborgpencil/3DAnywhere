import {
  addFeatureCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  updateSketchCircleCommand,
  updateSketchPointCommand,
  type IdGenerator,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { rebuildSignature, shouldAutoRebuild } from './rebuildSignature';

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedTriangle() {
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: seqIds() }));
  const planeId = findBasePlaneId(store.getDocument(), 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: 0, y: 0 },
    { id: 'p1', x: 40, y: 0 },
    { id: 'p2', x: 0, y: 30 },
  ];
  for (const p of pts) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: p.id,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      }),
    );
  }
  for (const [id, a, b] of [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p0'],
  ] as const) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: 'c0',
      kind: 'circle',
      centerPointId: 'p0',
      diameterMm: 4,
      construction: true,
    }),
  );
  const componentId = store.getDocument().activeComponentId;
  store.dispatch(
    addFeatureCommand(componentId, {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
  );
  return { store, sketchId };
}

describe('rebuildSignature', () => {
  it('is stable when nothing changes', () => {
    const { store } = seedTriangle();
    expect(rebuildSignature(store.getDocument())).toBe(rebuildSignature(store.getDocument()));
  });

  it('changes when a sketch point moves (node drag or solver move)', () => {
    const { store, sketchId } = seedTriangle();
    const before = rebuildSignature(store.getDocument());
    store.dispatch(updateSketchPointCommand(sketchId, 'p1', 60, 0));
    expect(rebuildSignature(store.getDocument())).not.toBe(before);
  });

  it('changes when a circle diameter changes', () => {
    const { store, sketchId } = seedTriangle();
    const before = rebuildSignature(store.getDocument());
    store.dispatch(updateSketchCircleCommand(sketchId, 'c0', 8));
    expect(rebuildSignature(store.getDocument())).not.toBe(before);
  });
});

describe('shouldAutoRebuild', () => {
  it('skips when the signature is unchanged', () => {
    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'a', featureCount: 1 }),
    ).toBe(false);
  });

  it('rebuilds on a change while there are features', () => {
    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'b', featureCount: 1 }),
    ).toBe(true);
  });

  it('rebuilds when the last feature goes away (undo last Extrude, New project)', () => {
    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'b', featureCount: 0 }),
    ).toBe(true);
  });

  it('never rebuilds an empty project that never had features', () => {
    expect(
      shouldAutoRebuild({ signature: '', featureCount: 0 }, { signature: 'b', featureCount: 0 }),
    ).toBe(false);
  });
});
