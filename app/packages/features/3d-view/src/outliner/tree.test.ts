import { describe, expect, it } from 'vitest';
import {
  addDrawLayerCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  ensure2DFolderCommand,
  findBasePlaneId,
  moveSketchToDrawContainerCommand,
  updateDrawLayerCommand,
} from '@3da/core';
import {
  buildOutlinerRows,
  collectDefaultCollapsedComboIds,
  listMoveTargetContainers,
} from './index';

describe('Outliner 2D folder & DrawLayerNode rows', () => {
  it('renders built-in 2D folder, DrawLayerNode metadata, cascade hiddenByParent, and locked container filtering', () => {
    const store = createDocumentStore(createDocument());
    let seq = 100;
    const nextId = () => `id-${String(++seq)}`;
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('XY plane missing');
    const folderId = nextId();
    const layer1Id = nextId();
    const layer2Id = nextId();
    const sk1Id = nextId();
    const sk2Id = nextId();

    store.dispatchBatch('Seed 2D folder and layers', [
      ensure2DFolderCommand(folderId),
      addDrawLayerCommand(
        { id: layer1Id, name: 'Cut Paths', color: '#2ec4b6', intent: 'cut' },
        folderId,
      ),
      addDrawLayerCommand(
        { id: layer2Id, name: 'Engrave', color: '#ff9f1c', intent: 'engrave' },
        folderId,
      ),
      createSketchCommand({ id: sk1Id, planeId: xyId, activate: false }),
      createSketchCommand({ id: sk2Id, planeId: xyId, activate: false }),
      moveSketchToDrawContainerCommand(sk1Id, layer1Id),
      moveSketchToDrawContainerCommand(sk2Id, layer2Id),
    ]);

    const rows = buildOutlinerRows(store.getDocument());
    const folderRow = rows.find((r) => r.id === folderId);
    expect(folderRow?.role).toBe('2d');
    expect(folderRow?.canDelete).toBe(false);
    expect(folderRow?.canReparent).toBe(false);

    const defaultCollapsed = collectDefaultCollapsedComboIds(store.getDocument());
    expect(defaultCollapsed.has(folderId)).toBe(false);
    expect(defaultCollapsed.has(layer1Id)).toBe(false);
    expect(defaultCollapsed.has(layer2Id)).toBe(false);

    const layer1Row = rows.find((r) => r.id === layer1Id);
    const layer2Row = rows.find((r) => r.id === layer2Id);
    expect(layer1Row?.canMoveUp).toBe(false);
    expect(layer1Row?.canMoveDown).toBe(true);
    expect(layer1Row?.statusTag?.text).toBe('cut');
    expect(layer2Row?.canMoveUp).toBe(true);
    expect(layer2Row?.canDelete).toBe(true);

    // Hiding layer1 cascades overridden / hiddenByParent to child sk1
    store.dispatch(updateDrawLayerCommand(layer1Id, { visible: false }));
    const afterHide = buildOutlinerRows(store.getDocument());
    const sk1AfterHide = afterHide.find((r) => r.id === sk1Id);
    expect(sk1AfterHide?.visible).toBe(false);
    expect(sk1AfterHide?.hiddenByParent).toBe(true);
    expect(sk1AfterHide?.statusTag?.text).toBe('overridden');

    // Locking layer2 excludes layer2 from sk1 move targets and marks sk2 as layer locked
    store.dispatch(updateDrawLayerCommand(layer2Id, { locked: true }));
    const docLocked = store.getDocument();
    const afterLock = buildOutlinerRows(docLocked);
    const sk2AfterLock = afterLock.find((r) => r.id === sk2Id);
    expect(sk2AfterLock?.statusTag?.text).toBe('layer locked');

    const sk1Node = docLocked.nodes[sk1Id];
    if (!sk1Node) throw new Error('sk1 missing');
    const targetsForSk1 = listMoveTargetContainers(docLocked, sk1Node);
    expect(targetsForSk1.some((t) => t.id === folderId)).toBe(true);
    expect(targetsForSk1.some((t) => t.id === layer2Id)).toBe(false);
  });
});
