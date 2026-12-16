import { describe, expect, it } from 'vitest';
import { createDefaultSvgDocumentDefaults, type SvgDocumentNode } from '../document/drawTypes';
import { collectComponentAnd2DSketchIds, createDocument } from '../document/factory';
import { createDocumentStore } from '../store/documentStore';
import {
  addDrawLayerCommand,
  addSvgDocumentCommand,
  autoSendSketchTo2DCommand,
  ensure2DFolderCommand,
  find2DFolder,
  isDrawNodeEffectivelyLocked,
  isDrawNodeEffectivelyVisible,
  isNodeInside2DFolder,
  moveSketchToDrawContainerCommand,
  removeDrawLayerCommand,
  removeSketchFromLayerCommand,
  removeSvgDocumentCommand,
  reorderDrawLayerCommand,
  updateDrawLayerCommand,
  updateSvgDocumentCommand,
} from './drawCommands';
import { addFeatureCommand } from './featureCommands';
import { addSketchEntitiesCommand, createSketchCommand } from './sketchCommands';

function makeSequentialIdGenerator() {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function makeBaseDocWithSketchAndExtrude() {
  const doc = createDocument({ idGenerator: makeSequentialIdGenerator() });
  const store = createDocumentStore(doc);
  const compId = doc.activeComponentId;
  const xyPlaneId = Object.values(doc.nodes).find(
    (node) => node.kind === 'plane' && node.source.kind === 'base' && node.source.plane === 'XY',
  )?.id;
  if (!xyPlaneId) throw new Error('XY plane missing');

  store.dispatch(
    createSketchCommand({
      id: 'sk-1',
      name: 'Sketch 1',
      parentId: compId,
      planeId: xyPlaneId,
    }),
  );
  store.dispatch(
    addSketchEntitiesCommand('sk-1', [
      { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
      { id: 'p2', kind: 'point', xMm: 20, yMm: 0, construction: false },
      {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      },
    ]),
  );
  store.dispatch(
    addFeatureCommand(compId, {
      id: 'ext-1',
      kind: 'extrude',
      name: 'Extrude 1',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
  );
  return { store, compId, xyPlaneId };
}

describe('drawCommands (2D folder, layers, SvgDocumentNode & auto-send)', () => {
  it('ensures the built-in 2D folder idempotently and supports undo', () => {
    const { store } = makeBaseDocWithSketchAndExtrude();
    store.dispatch(ensure2DFolderCommand('folder-2d'));
    const folder = find2DFolder(store.getDocument());
    expect(folder?.role).toBe('2d');
    expect(folder?.name).toBe('2D');

    store.dispatch(ensure2DFolderCommand('folder-2d-dup', { visible: false, locked: true }));
    const updated = find2DFolder(store.getDocument());
    expect(updated?.id).toBe('folder-2d');
    expect(updated?.visible).toBe(false);
    expect(updated?.locked).toBe(true);

    expect(store.undo()).toBe('document');
    expect(find2DFolder(store.getDocument())?.visible).toBe(true);
    expect(store.undo()).toBe('document');
    expect(find2DFolder(store.getDocument())).toBeUndefined();
  });

  it('auto-sends a finished sketch to the 2D folder without breaking downstream Part Extrude references', () => {
    const { store, compId } = makeBaseDocWithSketchAndExtrude();
    store.dispatch(autoSendSketchTo2DCommand('sk-1', { folderId: 'folder-2d' }));

    const doc = store.getDocument();
    expect(isNodeInside2DFolder(doc, 'sk-1')).toBe(true);
    expect(doc.nodes['sk-1']?.parentId).toBe('folder-2d');

    const comp = doc.nodes[compId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.childIds).not.toContain('sk-1');
      expect(comp.features[0]).toMatchObject({ kind: 'extrude', sketchId: 'sk-1' });
    }
    expect(doc.nodes['sk-1']?.kind).toBe('sketch');

    expect(store.undo()).toBe('document');
    expect(isNodeInside2DFolder(store.getDocument(), 'sk-1')).toBe(false);
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe(compId);
  });

  it('adds, updates, reorders, hides/locks (cascading), moves sketches, and removes layers safely', () => {
    const { store } = makeBaseDocWithSketchAndExtrude();
    store.dispatch(
      addDrawLayerCommand(
        { id: 'layer-cut', name: 'Cut', color: '#e5534b', intent: 'cut' },
        'folder-2d',
      ),
    );
    store.dispatch(
      addDrawLayerCommand(
        { id: 'layer-engrave', name: 'Engrave', color: '#ff8a3d', intent: 'engrave' },
        'folder-2d',
      ),
    );
    store.dispatch(moveSketchToDrawContainerCommand('sk-1', 'layer-cut'));

    let doc = store.getDocument();
    expect(doc.nodes['sk-1']?.parentId).toBe('layer-cut');
    expect(isDrawNodeEffectivelyVisible(doc, 'sk-1')).toBe(true);
    expect(isDrawNodeEffectivelyLocked(doc, 'sk-1')).toBe(false);

    // Hide + lock layer cascades to child sketch queries
    store.dispatch(
      updateDrawLayerCommand('layer-cut', {
        name: 'Outer Cut',
        visible: false,
        locked: true,
        color: '#2ec4c6',
      }),
    );
    doc = store.getDocument();
    expect(doc.nodes['layer-cut']?.name).toBe('Outer Cut');
    expect(isDrawNodeEffectivelyVisible(doc, 'sk-1')).toBe(false);
    expect(isDrawNodeEffectivelyLocked(doc, 'sk-1')).toBe(true);

    // Reorder Engrave before Outer Cut
    store.dispatch(reorderDrawLayerCommand('layer-engrave', 0));
    expect(find2DFolder(store.getDocument())?.childIds).toEqual(['layer-engrave', 'layer-cut']);

    // Move sketch between layers, remove back to 2D folder, and move back to layer-cut
    store.dispatch(moveSketchToDrawContainerCommand('sk-1', 'layer-engrave'));
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe('layer-engrave');
    store.dispatch(removeSketchFromLayerCommand('sk-1', 'folder-2d'));
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe('folder-2d');
    store.dispatch(moveSketchToDrawContainerCommand('sk-1', 'layer-engrave'));

    // Remove layer with keep-sketches preserves child sketch inside 2D folder
    store.dispatch(removeDrawLayerCommand('layer-engrave', 'keep-sketches'));
    doc = store.getDocument();
    expect(doc.nodes['layer-engrave']).toBeUndefined();
    expect(doc.nodes['sk-1']?.parentId).toBe('folder-2d');
    expect(isNodeInside2DFolder(doc, 'sk-1')).toBe(true);

    // Undo restores layer-engrave with sk-1 intact
    expect(store.undo()).toBe('document');
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe('layer-engrave');
  });

  it('creates, updates (auto-syncing viewBox), parents sketches inside, and removes SvgDocumentNode', () => {
    const { store, xyPlaneId } = makeBaseDocWithSketchAndExtrude();
    const docNode: SvgDocumentNode = {
      id: 'svg-doc-1',
      kind: 'svg-document',
      name: 'Document 1',
      parentId: 'folder-2d',
      visible: true,
      locked: false,
      planeId: xyPlaneId,
      childIds: [],
      ...createDefaultSvgDocumentDefaults('a4'),
    };
    store.dispatch(addSvgDocumentCommand(docNode, 'folder-2d'));
    store.dispatch(
      autoSendSketchTo2DCommand('sk-1', { folderId: 'folder-2d', targetDocumentId: 'svg-doc-1' }),
    );

    let current = store.getDocument().nodes['svg-doc-1'];
    expect(current?.kind).toBe('svg-document');
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe('svg-doc-1');

    // Updating widthMm/heightMm when autoSync is true updates center-origin viewBox
    store.dispatch(
      updateSvgDocumentCommand('svg-doc-1', {
        preset: 'custom',
        widthMm: 300,
        heightMm: 200,
        units: 'in',
        background: { kind: 'color', colorHex: '#f5f5f5' },
        exportSettings: { dpi: 300, strokeWidthMm: 0.1 },
      }),
    );
    current = store.getDocument().nodes['svg-doc-1'];
    expect(current?.kind).toBe('svg-document');
    if (current?.kind === 'svg-document') {
      expect(current.viewBox).toEqual({
        x: -150,
        y: -100,
        width: 300,
        height: 200,
        autoSync: true,
      });
      expect(current.units).toBe('in');
      expect(current.exportSettings.dpi).toBe(300);
    }

    // Lock document cascades lock to child sketch
    store.dispatch(updateSvgDocumentCommand('svg-doc-1', { locked: true }));
    expect(isDrawNodeEffectivelyLocked(store.getDocument(), 'sk-1')).toBe(true);

    // Delete with keep-sketches preserves sk-1 in 2D folder; delete-children removes it
    store.dispatch(removeSvgDocumentCommand('svg-doc-1', 'keep-sketches'));
    expect(store.getDocument().nodes['svg-doc-1']).toBeUndefined();
    expect(store.getDocument().nodes['sk-1']?.parentId).toBe('folder-2d');

    expect(store.undo()).toBe('document');
    store.dispatch(removeSvgDocumentCommand('svg-doc-1', 'delete-children'));
    expect(store.getDocument().nodes['sk-1']).toBeUndefined();
  });

  it('rejects malformed layer and SVG document inputs cleanly', () => {
    const { store, xyPlaneId } = makeBaseDocWithSketchAndExtrude();
    expect(() =>
      store.dispatch(
        addDrawLayerCommand(
          { id: 'l-bad', name: '  ', color: '#e5534b', intent: 'cut' },
          'folder-2d',
        ),
      ),
    ).toThrow(/invalid name/i);
    expect(() =>
      store.dispatch(
        addDrawLayerCommand(
          { id: 'l-bad2', name: 'Cut', color: 'not-a-hex', intent: 'cut' },
          'folder-2d',
        ),
      ),
    ).toThrow(/hex colour/i);
    expect(() =>
      store.dispatch(
        addSvgDocumentCommand(
          {
            id: 'doc-bad',
            kind: 'svg-document',
            name: 'Bad',
            parentId: 'folder-2d',
            visible: true,
            locked: false,
            planeId: 'missing-plane',
            childIds: [],
            ...createDefaultSvgDocumentDefaults('a4'),
          },
          'folder-2d',
        ),
      ),
    ).toThrow(/does not exist/i);
    expect(() =>
      store.dispatch(
        addSvgDocumentCommand(
          {
            id: 'doc-bad2',
            kind: 'svg-document',
            name: 'Bad Dim',
            parentId: 'folder-2d',
            visible: true,
            locked: false,
            planeId: xyPlaneId,
            childIds: [],
            ...createDefaultSvgDocumentDefaults('a4'),
            widthMm: -10,
          },
          'folder-2d',
        ),
      ),
    ).toThrow(/dimensions must be finite/i);
  });

  it('lists Component 1 sketches before 2D-folder sketches in chronological tree order', () => {
    const { store, compId, xyPlaneId } = makeBaseDocWithSketchAndExtrude();
    store.dispatch(
      createSketchCommand({
        id: 'sk-2',
        name: 'Sketch 2',
        parentId: compId,
        planeId: xyPlaneId,
      }),
    );
    store.dispatch(ensure2DFolderCommand('folder-2d'));
    store.dispatch(autoSendSketchTo2DCommand('sk-2', { folderId: 'folder-2d' }));
    expect(collectComponentAnd2DSketchIds(store.getDocument())).toEqual(['sk-1', 'sk-2']);
  });
});
