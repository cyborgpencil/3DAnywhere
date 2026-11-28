import { describe, expect, it } from 'vitest';
import {
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchEntityCommand,
  applyStatePatches,
  createCommand,
  createDocument,
  deleteSketchConstraintCommand,
  getNodeChildren,
  getSketchNode,
  removeNodeCommand,
  removeSketchEntityCommand,
  renameNodeCommand,
  renameProjectCommand,
  reorderChildNodeCommand,
  setActiveSketchCommand,
  setDisplayUnitCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  updateSketchPointCommand,
  type BodyNode,
  type SketchNode,
} from '@3da/core';

function createSeqIdGenerator() {
  let seq = 0;
  return () => {
    seq += 1;
    return `id-${String(seq)}`;
  };
}

function makeSketch(id: string, parentId: string, planeId: string): SketchNode {
  return {
    id,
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
}

describe('commands and document factory', () => {
  it('creates a valid initial document with Assembly 1, Component 1, and base planes', () => {
    const doc = createDocument({
      name: 'Bracket',
      idGenerator: createSeqIdGenerator(),
    });

    expect(doc.schemaVersion).toBe(1);
    expect(doc.name).toBe('Bracket');
    expect(doc.units).toEqual({ displayUnit: 'mm', precision: 0.01 });
    expect(doc.activeSketchId).toBeNull();

    const rootChildren = getNodeChildren(doc, doc.rootAssemblyId);
    expect(rootChildren.map((n) => n.name)).toEqual(['Component 1']);

    const compChildren = getNodeChildren(doc, doc.activeComponentId);
    expect(compChildren.map((n) => n.name)).toEqual(['XY Plane', 'XZ Plane', 'YZ Plane']);
  });

  it('produces reversible Immer patches via createCommand and project commands', () => {
    const doc = createDocument({ idGenerator: createSeqIdGenerator() });
    const rename = renameProjectCommand('Housing');
    const r1 = rename.apply(doc);

    expect(r1.nextDoc.name).toBe('Housing');
    expect(r1.patches.length).toBeGreaterThan(0);
    expect(applyStatePatches(r1.nextDoc, r1.inversePatches)).toEqual(doc);

    const setUnits = setDisplayUnitCommand('in');
    const r2 = setUnits.apply(r1.nextDoc);
    expect(r2.nextDoc.units).toEqual({ displayUnit: 'in', precision: 0.001 });
    expect(applyStatePatches(r2.nextDoc, r2.inversePatches)).toEqual(r1.nextDoc);

    const noop = createCommand('noop', 'No-op', () => undefined).apply(doc);
    expect(noop.patches).toEqual([]);
    expect(noop.inversePatches).toEqual([]);
    expect(noop.nextDoc).toBe(doc);
  });

  it('applies and reverses Outliner tree commands including recursive node removal', () => {
    const doc0 = createDocument({ idGenerator: createSeqIdGenerator() });
    const compChildren = getNodeChildren(doc0, doc0.activeComponentId);
    const xyPlane = compChildren[0];
    if (!xyPlane) {
      throw new Error('Expected XY base plane');
    }

    const folderId = 'folder-1';
    const sketchId = 'sketch-1';
    const bodyId = 'body-1';

    const doc1 = addNodeCommand({
      id: folderId,
      kind: 'folder',
      name: 'Sketches',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      childIds: [],
    }).apply(doc0).nextDoc;

    const doc2 = addNodeCommand(makeSketch(sketchId, folderId, xyPlane.id)).apply(doc1).nextDoc;
    const bodyNode: BodyNode = {
      id: bodyId,
      kind: 'body',
      name: 'Body 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: null,
    };
    const doc3 = addNodeCommand(bodyNode).apply(doc2).nextDoc;
    const doc4 = setActiveSketchCommand(sketchId).apply(doc3).nextDoc;
    const doc5 = renameNodeCommand(bodyId, 'Main Body').apply(doc4).nextDoc;
    const doc6 = setNodeVisibilityCommand(bodyId, false).apply(doc5).nextDoc;
    const doc7 = setNodeLockedCommand(bodyId, true).apply(doc6).nextDoc;
    const doc8 = reorderChildNodeCommand(doc0.activeComponentId, bodyId, 0).apply(doc7).nextDoc;

    expect(getNodeChildren(doc8, doc0.activeComponentId)[0]?.id).toBe(bodyId);
    expect(doc8.nodes[bodyId]?.name).toBe('Main Body');
    expect(doc8.nodes[bodyId]?.visible).toBe(false);
    expect(doc8.nodes[bodyId]?.locked).toBe(true);
    expect(doc8.activeSketchId).toBe(sketchId);

    // Removing the folder removes the nested sketch and clears activeSketchId.
    const removedResult = removeNodeCommand(folderId).apply(doc8);
    expect(removedResult.nextDoc.nodes[folderId]).toBeUndefined();
    expect(removedResult.nextDoc.nodes[sketchId]).toBeUndefined();
    expect(removedResult.nextDoc.activeSketchId).toBeNull();
    expect(applyStatePatches(removedResult.nextDoc, removedResult.inversePatches)).toEqual(doc8);
  });

  it('adds, updates, and removes sketch entities and constraints cleanly', () => {
    const doc0 = createDocument({ idGenerator: createSeqIdGenerator() });
    const xyPlaneId = getNodeChildren(doc0, doc0.activeComponentId)[0]?.id ?? '';
    const sketchId = 'sketch-1';
    const doc1 = addNodeCommand(makeSketch(sketchId, doc0.activeComponentId, xyPlaneId)).apply(
      doc0,
    ).nextDoc;

    const doc2 = addSketchEntityCommand(sketchId, {
      id: 'pt-1',
      kind: 'point',
      xMm: 10,
      yMm: 20,
      construction: false,
    }).apply(doc1).nextDoc;

    const doc3 = addSketchEntityCommand(sketchId, {
      id: 'cir-1',
      kind: 'circle',
      centerPointId: 'pt-1',
      diameterMm: 30,
      construction: false,
    }).apply(doc2).nextDoc;

    const doc4 = updateSketchPointCommand(sketchId, 'pt-1', 25, 40).apply(doc3).nextDoc;
    const doc5 = addSketchConstraintCommand(sketchId, {
      id: 'c-1',
      kind: 'fix',
      entityIds: ['pt-1'],
    }).apply(doc4).nextDoc;

    const sketch = getSketchNode(doc5, sketchId);
    expect(sketch?.entities['pt-1']).toEqual({
      id: 'pt-1',
      kind: 'point',
      xMm: 25,
      yMm: 40,
      construction: false,
    });
    expect(sketch?.entities['cir-1']).toEqual({
      id: 'cir-1',
      kind: 'circle',
      centerPointId: 'pt-1',
      diameterMm: 30,
      construction: false,
    });
    expect(sketch?.constraints['c-1']?.kind).toBe('fix');

    const rDelC = deleteSketchConstraintCommand(sketchId, 'c-1').apply(doc5);
    expect(getSketchNode(rDelC.nextDoc, sketchId)?.constraints['c-1']).toBeUndefined();
    expect(applyStatePatches(rDelC.nextDoc, rDelC.inversePatches)).toEqual(doc5);

    const rDelE = removeSketchEntityCommand(sketchId, 'cir-1').apply(rDelC.nextDoc);
    expect(getSketchNode(rDelE.nextDoc, sketchId)?.entities['cir-1']).toBeUndefined();
    expect(applyStatePatches(rDelE.nextDoc, rDelE.inversePatches)).toEqual(rDelC.nextDoc);
  });

  it('rejects invalid tree and sketch targets', () => {
    const doc = createDocument({ idGenerator: createSeqIdGenerator() });
    expect(() => removeNodeCommand(doc.rootAssemblyId).apply(doc)).toThrow();
    expect(() => renameNodeCommand('missing', 'X').apply(doc)).toThrow();
    expect(() => setActiveSketchCommand(doc.activeComponentId).apply(doc)).toThrow();
    expect(() =>
      addSketchEntityCommand(doc.activeComponentId, {
        id: 'pt-1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }).apply(doc),
    ).toThrow();
  });
});
