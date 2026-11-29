import { describe, expect, it } from 'vitest';
import { addNodeCommand, createDocument, createDocumentStore, type FolderNode } from '@3da/core';
import { addComponent, addFolder, isolateNode, showAllNodes } from './actions';
import { buildOutlinerRows, isNodeShown } from './tree';

function seq() {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

describe('outliner tree helpers', () => {
  it('lists the assembly, component, and a new folder, and filters by search', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const folderId = addFolder(store, store.getDocument().rootAssemblyId, nextId);
    const rows = buildOutlinerRows(store.getDocument());
    expect(rows[0]?.kind).toBe('assembly');
    expect(rows.some((row) => row.id === folderId && row.name === 'Folder 1')).toBe(true);
    const filtered = buildOutlinerRows(store.getDocument(), 'Folder');
    expect(filtered.some((row) => row.id === folderId)).toBe(true);
    expect(filtered.some((row) => row.kind === 'assembly')).toBe(true);
    expect(filtered.some((row) => row.kind === 'plane')).toBe(false);
  });

  it('adds a component with base planes and isolates a folder', () => {
    const nextId = seq();
    const store = createDocumentStore(createDocument({ idGenerator: nextId }));
    const first = store.getDocument().activeComponentId;
    const second = addComponent(store, store.getDocument().rootAssemblyId, nextId);
    expect(store.getDocument().activeComponentId).toBe(second);
    expect(store.getDocument().nodes[second]?.kind).toBe('component');
    const folder: FolderNode = {
      id: nextId(),
      kind: 'folder',
      name: 'Keep',
      parentId: store.getDocument().rootAssemblyId,
      visible: true,
      locked: false,
      childIds: [],
    };
    store.dispatch(addNodeCommand(folder));
    isolateNode(store, folder.id);
    expect(isNodeShown(store.getDocument(), folder.id)).toBe(true);
    expect(isNodeShown(store.getDocument(), first)).toBe(false);
    showAllNodes(store);
    expect(isNodeShown(store.getDocument(), first)).toBe(true);
  });
});
