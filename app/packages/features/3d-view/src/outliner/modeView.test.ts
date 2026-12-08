import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  setNodeVisibilityCommand,
  type BodyNode,
  type FolderNode,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import { buildOutlinerRows } from './tree';
import { ghostNodeIds, isNodeDrawn, modeViewTag, otherModeKind, type ModeView } from './modeView';
import { hasHiddenNodes, isNodeShown, isParentHidden } from './visibility';
import { showAllNodes } from './actions';

function docWithSketchAndBody(): { doc: ProjectDocument; sketchId: string; bodyId: string } {
  const base = createDocument();
  const parentId = base.activeComponentId;
  const planeId = Object.keys(base.nodes).find((id) => base.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId,
    visible: true,
    locked: false,
    planeId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
  const body: BodyNode = {
    id: 'bd-1',
    kind: 'body',
    name: 'Body 1',
    parentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
  };
  const component = base.nodes[parentId];
  if (component?.kind !== 'component') throw new Error('component expected');
  const doc: ProjectDocument = {
    ...base,
    nodes: {
      ...base.nodes,
      [parentId]: { ...component, childIds: [...component.childIds, sketch.id, body.id] },
      [sketch.id]: sketch,
      [body.id]: body,
    },
  };
  return { doc, sketchId: sketch.id, bodyId: body.id };
}

const none = new Set<string>();

describe('unified Outliner visibility (Fix C + Item 4)', () => {
  it('maps each mode to its cross-mode node kind', () => {
    expect(otherModeKind('part')).toBe('sketch');
    expect(otherModeKind('sketch')).toBe('body');
  });

  it('uses unified document visibility across Part and Sketch (no auto-hidden mode tag)', () => {
    const { doc, sketchId, bodyId } = docWithSketchAndBody();
    const part: ModeView = { mode: 'part', shown: none };
    const sketch: ModeView = { mode: 'sketch', shown: none };
    expect(modeViewTag(doc, sketchId, part)).toBeNull();
    expect(modeViewTag(doc, bodyId, sketch)).toBeNull();
    expect(isNodeDrawn(doc, sketchId, part)).toBe(true);
    expect(isNodeDrawn(doc, bodyId, sketch)).toBe(true);
    expect(ghostNodeIds(doc, part)).toEqual([sketchId]);
    expect(ghostNodeIds(doc, sketch)).toEqual([bodyId]);

    const hiddenSketch = {
      ...doc,
      nodes: { ...doc.nodes, [sketchId]: { ...doc.nodes[sketchId], visible: false } },
    } as ProjectDocument;
    expect(isNodeDrawn(hiddenSketch, sketchId, part)).toBe(false);
    expect(ghostNodeIds(hiddenSketch, part)).toEqual([]);
  });

  it('enforces parent visibility overrides and Show all across nested folders', () => {
    const { doc, sketchId } = docWithSketchAndBody();
    const store = createDocumentStore(doc);
    const folder: FolderNode = {
      id: 'fld-1',
      kind: 'folder',
      name: 'Refs',
      parentId: doc.rootAssemblyId,
      visible: false,
      locked: false,
      childIds: ['sk-child'],
    };
    const childSketch: SketchNode = {
      id: 'sk-child',
      kind: 'sketch',
      name: 'Nested Sketch',
      parentId: folder.id,
      visible: true,
      locked: false,
      planeId: Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '',
      entities: {},
      dimensions: {},
      constraints: {},
    };
    const root = doc.nodes[doc.rootAssemblyId];
    if (root?.kind !== 'assembly') throw new Error('root');
    const nextStore = createDocumentStore({
      ...doc,
      nodes: {
        ...doc.nodes,
        [doc.rootAssemblyId]: { ...root, childIds: [...root.childIds, folder.id] },
        [folder.id]: folder,
        [childSketch.id]: childSketch,
      },
    });
    const d = nextStore.getDocument();
    expect(isParentHidden(d, childSketch.id)).toBe(true);
    expect(isNodeShown(d, childSketch.id)).toBe(false);
    expect(hasHiddenNodes(d)).toBe(true);

    const rows = buildOutlinerRows(d, '');
    const childRow = rows.find((r) => r.id === childSketch.id);
    const folderRow = rows.find((r) => r.id === folder.id);
    expect(folderRow?.visible).toBe(false);
    expect(childRow?.visible).toBe(false);
    expect(childRow?.ownVisible).toBe(true);
    expect(childRow?.hiddenByParent).toBe(true);
    expect(childRow?.statusTag?.text).toBe('overridden');

    showAllNodes(nextStore);
    expect(isNodeShown(nextStore.getDocument(), childSketch.id)).toBe(true);
    expect(hasHiddenNodes(nextStore.getDocument())).toBe(false);

    store.dispatch(setNodeVisibilityCommand(sketchId, false));
    expect(isNodeShown(store.getDocument(), sketchId)).toBe(false);
    showAllNodes(store);
    expect(isNodeShown(store.getDocument(), sketchId)).toBe(true);
  });
});
