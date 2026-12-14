import { describe, expect, it, vi } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  findBasePlaneId,
  type BooleanFeature,
  type ExtrudeFeature,
  type SplitFeature,
} from '@3da/core';
import {
  addFolder,
  buildOutlinerRows,
  hasHiddenNodes,
  paramBodyRowId,
  paramGroupRowId,
  showAllNodes,
} from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';
import {
  addNodesHere,
  buildOutlinerActions,
  canAddNodesHere,
  deleteOutlinerNode,
  reorderOutlinerNode,
} from './outlinerActions';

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

  it('toggles parametric parent & individual child slots independently without hiding parent component', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const planeId = findBasePlaneId(store.getDocument(), 'XY') ?? '';
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'p-1',
        definitionId: 'parametric-enclosure',
        name: 'Enclosure',
        componentId: compId,
        values: {},
        updatedAt: 1,
        planes: [],
        sketches: [
          { id: 'sk-a', name: 'Sketch A', planeId, rects: [{ x: 0, y: 0, w: 10, h: 10 }] },
          { id: 'sk-b', name: 'Sketch B', planeId, rects: [{ x: 20, y: 0, w: 10, h: 10 }] },
        ],
        features: [
          {
            id: 'ex-a',
            name: 'Bottom Panel',
            kind: 'extrude',
            op: 'new',
            sketchId: 'sk-a',
            distanceMm: 10,
          },
          {
            id: 'ex-b',
            name: 'Top Panel',
            kind: 'extrude',
            op: 'new',
            sketchId: 'sk-b',
            distanceMm: 10,
          },
        ],
      }),
    );
    const actions = buildOutlinerActions({
      runtime,
      selectedId: null,
      setSelectedId: vi.fn(),
      setMenuId: vi.fn(),
      setRenamingId: vi.fn(),
      setRenameValue: vi.fn(),
      renameValue: '',
      renamingId: null,
      setOpen: vi.fn(),
      setDocked: vi.fn(),
      selectNode: vi.fn(),
      onOpenNewComponent: vi.fn(),
      onHeaderPointerDown: vi.fn(),
    });
    const groupId = paramGroupRowId('p-1');
    const slotAId = paramBodyRowId('p-1', 'ex-a');
    const slotBId = paramBodyRowId('p-1', 'ex-b');

    // Hide individual slot A without hiding Component 1 or slot B.
    actions.onToggleVisible(slotAId);
    let doc = store.getDocument();
    expect(doc.nodes[compId]?.visible).toBe(true);
    expect(doc.nodes[slotAId]?.visible).toBe(false);
    expect(hasHiddenNodes(doc)).toBe(true);
    let rows = buildOutlinerRows(doc, '', undefined, 'all', new Set([groupId]));
    expect(rows.find((r) => r.id === groupId)?.visible).toBe(true);
    // Expanding shows slot A hidden and slot B visible.
    rows = buildOutlinerRows(doc, '', undefined, 'all', new Set());
    expect(rows.find((r) => r.id === slotAId)?.visible).toBe(false);
    expect(rows.find((r) => r.id === slotBId)?.visible).toBe(true);

    // Toggle parent hides remaining visible slot B; now both children & parent read hidden.
    actions.onToggleVisible(groupId);
    doc = store.getDocument();
    expect(doc.nodes[compId]?.visible).toBe(true);
    expect(doc.nodes[slotAId]?.visible).toBe(false);
    expect(doc.nodes[slotBId]?.visible).toBe(false);
    rows = buildOutlinerRows(doc, '', undefined, 'all', new Set([groupId]));
    expect(rows.find((r) => r.id === groupId)?.visible).toBe(false);

    // Toggle parent again restores both slots to visible.
    actions.onToggleVisible(groupId);
    doc = store.getDocument();
    expect(doc.nodes[slotAId]?.visible).toBe(true);
    expect(doc.nodes[slotBId]?.visible).toBe(true);

    // Clear hidden owned sketches too, then hide slot A again and verify Show all restores all.
    showAllNodes(store);
    expect(hasHiddenNodes(store.getDocument())).toBe(false);
    actions.onToggleVisible(slotAId);
    expect(hasHiddenNodes(store.getDocument())).toBe(true);
    showAllNodes(store);
    expect(store.getDocument().nodes[slotAId]?.visible).toBe(true);
    expect(hasHiddenNodes(store.getDocument())).toBe(false);
  });

  it('toggles all constituent child bodies when hiding and showing a Boolean combo', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const targetFeat: ExtrudeFeature = {
      id: 'ex-t',
      kind: 'extrude',
      name: 'Target',
      suppressed: false,
      sketchId: 'sk-t',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
      operation: 'new-body',
    };
    const toolFeat: ExtrudeFeature = {
      id: 'ex-u',
      kind: 'extrude',
      name: 'Tool',
      suppressed: false,
      sketchId: 'sk-u',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
      operation: 'new-body',
    };
    const boolFeat: BooleanFeature = {
      id: 'bool-1',
      kind: 'boolean',
      name: 'Boolean 1',
      suppressed: false,
      operation: 'union',
      targetBodyId: 'ex-t',
      toolBodyIds: ['ex-u'],
      keepTools: true,
    };
    store.dispatchBatch('Seed boolean', [
      addFeatureCommand(compId, targetFeat),
      addFeatureCommand(compId, toolFeat),
      addFeatureCommand(compId, boolFeat),
      addNodeCommand({
        id: 'b-t',
        kind: 'body',
        name: 'Target',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-t',
      }),
      addNodeCommand({
        id: 'b-u',
        kind: 'body',
        name: 'Tool',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-u',
      }),
    ]);
    const actions = buildOutlinerActions({
      runtime,
      selectedId: null,
      setSelectedId: vi.fn(),
      setMenuId: vi.fn(),
      setRenamingId: vi.fn(),
      setRenameValue: vi.fn(),
      renameValue: '',
      renamingId: null,
      setOpen: vi.fn(),
      setDocked: vi.fn(),
      selectNode: vi.fn(),
      onOpenNewComponent: vi.fn(),
      onHeaderPointerDown: vi.fn(),
    });
    actions.onToggleVisible('bool:bool-1');
    expect(store.getDocument().nodes['b-t']?.visible).toBe(false);
    expect(store.getDocument().nodes['b-u']?.visible).toBe(false);

    actions.onToggleVisible('bool:bool-1');
    expect(store.getDocument().nodes['b-t']?.visible).toBe(true);
    expect(store.getDocument().nodes['b-u']?.visible).toBe(true);
  });

  it('re-parents selected objects into containers and after siblings via Add here with 1-step Undo', () => {
    const { store, runtime } = makeRuntime();
    const compId = store.getDocument().activeComponentId;
    const fldId = addFolder(store, compId, runtime.nextId);
    const fld2Id = addFolder(store, fldId, runtime.nextId);
    store.dispatchBatch('Seed add-here nodes', [
      addNodeCommand({
        id: 'b-move',
        kind: 'body',
        name: 'Disc',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
      addNodeCommand({
        id: 'b-anchor',
        kind: 'body',
        name: 'Anchor',
        parentId: fldId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    ]);

    expect(canAddNodesHere(store.getDocument(), ['b-move'], fldId)).toBe(true);
    expect(canAddNodesHere(store.getDocument(), ['b-move'], 'b-move')).toBe(false);
    // Reject moving a folder into its own descendant
    expect(addNodesHere(runtime, [fldId], fld2Id).movedCount).toBe(0);
    expect(canAddNodesHere(store.getDocument(), [fldId], fldId)).toBe(false);

    // Move body into Bracket Group container
    const intoRes = addNodesHere(runtime, ['b-move'], fldId);
    expect(intoRes.movedCount).toBe(1);
    expect(intoRes.intoContainer).toBe(true);
    expect(store.getDocument().nodes['b-move']?.parentId).toBe(fldId);

    // 1-step Undo returns body to compId
    expect(store.undo()).toBe('document');
    expect(store.getDocument().nodes['b-move']?.parentId).toBe(compId);

    // Move body beside a sibling inside Bracket Group
    const besideRes = addNodesHere(runtime, ['b-move'], 'b-anchor');
    expect(besideRes.movedCount).toBe(1);
    expect(besideRes.intoContainer).toBe(false);
    expect(store.getDocument().nodes['b-move']?.parentId).toBe(fldId);
  });
});
