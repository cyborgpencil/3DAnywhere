import { describe, expect, it, vi } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  createDocument,
  createDocumentStore,
  type ExtrudeFeature,
  type SplitFeature,
} from '@3da/core';
import { addFolder } from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';
import { buildOutlinerActions, deleteOutlinerNode, reorderOutlinerNode } from './outlinerActions';

function makeRuntime() {
  const store = createDocumentStore(createDocument({ name: 'OutlinerActionsTest' }));
  let seq = 100;
  const runtime = {
    store,
    nextId: () => `id-${String(++seq)}`,
  } as unknown as AppRuntime;
  return { store, runtime };
}

describe('outlinerActions', () => {
  it('deletes a body node and its source extrude feature in one undoable batch', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const extrude: ExtrudeFeature = {
      id: 'ex-1',
      kind: 'extrude',
      name: 'Extrude 1',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
      operation: 'new-body',
    };
    store.dispatchBatch('Seed body', [
      addFeatureCommand(compId, extrude),
      addNodeCommand({
        id: 'b-1',
        kind: 'body',
        name: 'Body 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
    ]);

    deleteOutlinerNode(runtime, 'b-1');
    const afterDelete = store.getDocument();
    expect(afterDelete.nodes['b-1']).toBeUndefined();
    const comp = afterDelete.nodes[compId];
    expect(comp?.kind === 'component' ? comp.features.length : -1).toBe(0);

    expect(store.undo()).toBe('document');
    const afterUndo = store.getDocument();
    expect(afterUndo.nodes['b-1']?.kind).toBe('body');
    const restoredComp = afterUndo.nodes[compId];
    expect(restoredComp?.kind === 'component' ? restoredComp.features.length : 0).toBe(1);
  });

  it('updates Split keep when deleting one side body and removes Split when both sides deleted', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const split: SplitFeature = {
      id: 'sp-1',
      kind: 'split',
      name: 'Split 1',
      suppressed: false,
      bodyId: 'ex-1',
      tool: { kind: 'plane', plane: 'XY', offsetMm: 5 },
      keep: 'both',
    };
    store.dispatchBatch('Seed split', [
      addFeatureCommand(compId, split),
      addNodeCommand({
        id: 'b-a',
        kind: 'body',
        name: 'Body A',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'sp-1.A',
      }),
      addNodeCommand({
        id: 'b-b',
        kind: 'body',
        name: 'Body B',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'sp-1.B',
      }),
    ]);

    deleteOutlinerNode(runtime, 'b-a');
    let comp = store.getDocument().nodes[compId];
    const spAfterA = comp?.kind === 'component' ? comp.features[0] : undefined;
    expect(spAfterA?.kind === 'split' ? spAfterA.keep : null).toBe('b');
    expect(store.getDocument().nodes['b-b']).toBeDefined();

    deleteOutlinerNode(runtime, 'b-b');
    comp = store.getDocument().nodes[compId];
    expect(comp?.kind === 'component' ? comp.features.length : -1).toBe(0);
  });

  it('reorders siblings before/after and reparents leaves into plain folders', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const folderId = addFolder(store, compId, runtime.nextId);
    store.dispatchBatch('Seed bodies', [
      addNodeCommand({
        id: 'b-1',
        kind: 'body',
        name: 'Body 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
      addNodeCommand({
        id: 'b-2',
        kind: 'body',
        name: 'Body 2',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    ]);

    reorderOutlinerNode(runtime, 'b-2', 'b-1', 'before');
    const comp = store.getDocument().nodes[compId];
    const childIds = comp?.kind === 'component' ? comp.childIds : [];
    expect(childIds.indexOf('b-2')).toBeLessThan(childIds.indexOf('b-1'));

    reorderOutlinerNode(runtime, 'b-2', 'b-1', 'after');
    const compAfter = store.getDocument().nodes[compId];
    const idsAfter = compAfter?.kind === 'component' ? compAfter.childIds : [];
    expect(idsAfter.indexOf('b-2')).toBeGreaterThan(idsAfter.indexOf('b-1'));

    const actions = buildOutlinerActions({
      runtime,
      selectedId: 'b-1',
      setSelectedId: vi.fn(),
      setMenuId: vi.fn(),
      setRenamingId: vi.fn(),
      setRenameValue: vi.fn(),
      renameValue: 'Ignored',
      renamingId: 'b-1',
      setOpen: vi.fn(),
      setDocked: vi.fn(),
      selectNode: vi.fn(),
      onOpenNewComponent: vi.fn(),
      onHeaderPointerDown: vi.fn(),
    });
    actions.onReparent?.('b-1', folderId);
    expect(store.getDocument().nodes['b-1']?.parentId).toBe(folderId);
  });

  it('cancels rename without modifying node name', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const setRenamingId = vi.fn();
    const actions = buildOutlinerActions({
      runtime,
      selectedId: compId,
      setSelectedId: vi.fn(),
      setMenuId: vi.fn(),
      setRenamingId,
      setRenameValue: vi.fn(),
      renameValue: 'ChangedName',
      renamingId: compId,
      setOpen: vi.fn(),
      setDocked: vi.fn(),
      selectNode: vi.fn(),
      onOpenNewComponent: vi.fn(),
      onHeaderPointerDown: vi.fn(),
    });

    actions.onCancelRename?.();
    expect(setRenamingId).toHaveBeenCalledWith(null);
    expect(store.getDocument().nodes[compId]?.name).not.toBe('ChangedName');
  });
});
