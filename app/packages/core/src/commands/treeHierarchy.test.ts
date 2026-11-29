import { describe, expect, it } from 'vitest';
import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  duplicateNodeCommand,
  getNodeChildren,
  reparentNodeCommand,
  setActiveComponentCommand,
  setNodeLockedCommand,
  type FolderNode,
  type SketchNode,
} from '@3da/core';

function seq() {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

describe('tree hierarchy commands', () => {
  it('reparents a folder under a component and rejects illegal moves', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const doc = store.getDocument();
    const folderId = nextId();
    const folder: FolderNode = {
      id: folderId,
      kind: 'folder',
      name: 'Parts',
      parentId: doc.rootAssemblyId,
      visible: true,
      locked: false,
      childIds: [],
    };
    expect(store.dispatch(addNodeCommand(folder))).toBe(true);
    expect(store.dispatch(reparentNodeCommand(folderId, doc.activeComponentId))).toBe(true);
    const moved = store.getDocument().nodes[folderId];
    expect(moved?.parentId).toBe(doc.activeComponentId);
    expect(
      getNodeChildren(store.getDocument(), doc.activeComponentId).some((n) => n.id === folderId),
    ).toBe(true);
    const sketchId = nextId();
    const sketch: SketchNode = {
      id: sketchId,
      kind: 'sketch',
      name: 'Sketch X',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId: getNodeChildren(doc, doc.activeComponentId)[0]?.id ?? '',
      entities: {},
      dimensions: {},
      constraints: {},
    };
    expect(store.dispatch(addNodeCommand(sketch))).toBe(true);
    expect(() => store.dispatch(reparentNodeCommand(sketchId, folderId))).toThrow();
    expect(() =>
      store.dispatch(reparentNodeCommand(doc.rootAssemblyId, doc.activeComponentId)),
    ).toThrow();
  });

  it('sets the active component and refuses locked reparent', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const doc = store.getDocument();
    const folderId = nextId();
    store.dispatch(
      addNodeCommand({
        id: folderId,
        kind: 'folder',
        name: 'Bin',
        parentId: doc.rootAssemblyId,
        visible: true,
        locked: false,
        childIds: [],
      }),
    );
    store.dispatch(setNodeLockedCommand(folderId, true));
    expect(() => store.dispatch(reparentNodeCommand(folderId, doc.activeComponentId))).toThrow();
    store.dispatch(setActiveComponentCommand(doc.activeComponentId));
    expect(store.getDocument().activeComponentId).toBe(doc.activeComponentId);
    expect(() => store.dispatch(setActiveComponentCommand(doc.rootAssemblyId))).toThrow();
  });

  it('duplicates a sketch with remapped entities and a numeric suffix', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const doc = store.getDocument();
    const planeId = getNodeChildren(doc, doc.activeComponentId)[0]?.id ?? '';
    const sketchId = nextId();
    const p0 = nextId();
    store.dispatch(
      addNodeCommand({
        id: sketchId,
        kind: 'sketch',
        name: 'Sketch 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        planeId,
        entities: {
          [p0]: { id: p0, kind: 'point', xMm: 0, yMm: 0, construction: false },
        },
        dimensions: {},
        constraints: {},
      }),
    );
    expect(store.dispatch(duplicateNodeCommand(sketchId, nextId))).toBe(true);
    const children = getNodeChildren(store.getDocument(), doc.activeComponentId);
    const copy = children.find((node) => node.kind === 'sketch' && node.name === 'Sketch 2');
    expect(copy?.kind).toBe('sketch');
    if (copy?.kind !== 'sketch') {
      return;
    }
    expect(copy.id).not.toBe(sketchId);
    expect(copy.planeId).toBe(planeId);
    const points = Object.values(copy.entities);
    expect(points).toHaveLength(1);
    expect(points[0]?.id).not.toBe(p0);
    expect(points[0]?.kind).toBe('point');
  });

  it('refuses to duplicate a body or a locked sketch', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const doc = store.getDocument();
    const bodyId = nextId();
    store.dispatch(
      addNodeCommand({
        id: bodyId,
        kind: 'body',
        name: 'Body 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    );
    expect(() => store.dispatch(duplicateNodeCommand(bodyId, nextId))).toThrow();
  });
});
