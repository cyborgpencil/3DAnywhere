import { describe, expect, it } from 'vitest';
import { applySketchTrimCommand } from './sketchTrimCommand';
import {
  CURRENT_SCHEMA_VERSION,
  addAxisCommand,
  addFeatureCommand,
  addNodeCommand,
  addPlaneCommand,
  addPointCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  applyStatePatches,
  createCommand,
  createDocument,
  createSketchCommand,
  deleteSketchConstraintCommand,
  findBasePlaneId,
  getNodeChildren,
  getSketchNode,
  mergeSketchPointsCommand,
  removeNodeCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  buildCloneSketchEntitiesCommands,
  buildDeleteSketchEntitiesCommands,
  createDocumentStore,
  setEntityConstructionCommand,
  renameNodeCommand,
  renameProjectCommand,
  reorderChildNodeCommand,
  replaceFeatureCommand,
  setActiveSketchCommand,
  setDisplayUnitCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  setSketchPlaneCommand,
  translatePlaneCommand,
  updateAxisCommand,
  updateMoveFeatureCommand,
  updatePlaneCommand,
  updatePointCommand,
  updateSketchCircleCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  updateSplitFeatureCommand,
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
  it('creates documents and applies/reverses project, tree, sketch, dimension, and merge commands', () => {
    const doc = createDocument({
      name: 'Bracket',
      idGenerator: createSeqIdGenerator(),
    });

    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.name).toBe('Bracket');
    expect(doc.units).toEqual({ displayUnit: 'mm', precision: 0.01 });
    expect(doc.activeSketchId).toBeNull();

    const rootChildren = getNodeChildren(doc, doc.rootAssemblyId);
    expect(rootChildren.map((n) => n.name)).toEqual(['Component 1']);

    const compChildren = getNodeChildren(doc, doc.activeComponentId);
    expect(compChildren.map((n) => n.name)).toEqual(['XY Plane', 'XZ Plane', 'YZ Plane']);

    // Reversible Immer patches via createCommand and project commands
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

    // Outliner tree commands and recursive node removal
    const doc0 = createDocument({ idGenerator: createSeqIdGenerator() });
    const xyPlane = getNodeChildren(doc0, doc0.activeComponentId)[0];
    if (!xyPlane) throw new Error('Expected XY base plane');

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

    const removedResult = removeNodeCommand(folderId).apply(doc8);
    expect(removedResult.nextDoc.nodes[folderId]).toBeUndefined();
    expect(removedResult.nextDoc.nodes[sketchId]).toBeUndefined();
    expect(removedResult.nextDoc.activeSketchId).toBeNull();
    expect(applyStatePatches(removedResult.nextDoc, removedResult.inversePatches)).toEqual(doc8);

    // Sketch entities and constraints
    const entDoc0 = createDocument({ idGenerator: createSeqIdGenerator() });
    const xyId = getNodeChildren(entDoc0, entDoc0.activeComponentId)[0]?.id ?? '';
    const entDoc1 = addNodeCommand(makeSketch(sketchId, entDoc0.activeComponentId, xyId)).apply(
      entDoc0,
    ).nextDoc;
    const entDoc2 = addSketchEntityCommand(sketchId, {
      id: 'pt-1',
      kind: 'point',
      xMm: 10,
      yMm: 20,
      construction: false,
    }).apply(entDoc1).nextDoc;
    const entDoc3 = addSketchEntityCommand(sketchId, {
      id: 'cir-1',
      kind: 'circle',
      centerPointId: 'pt-1',
      diameterMm: 30,
      construction: false,
    }).apply(entDoc2).nextDoc;
    const entDoc4 = updateSketchPointCommand(sketchId, 'pt-1', 25, 40).apply(entDoc3).nextDoc;
    const entDoc5 = addSketchConstraintCommand(sketchId, {
      id: 'c-1',
      kind: 'fix',
      entityIds: ['pt-1'],
    }).apply(entDoc4).nextDoc;

    const sketch = getSketchNode(entDoc5, sketchId);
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

    const rDelC = deleteSketchConstraintCommand(sketchId, 'c-1').apply(entDoc5);
    expect(getSketchNode(rDelC.nextDoc, sketchId)?.constraints['c-1']).toBeUndefined();
    expect(applyStatePatches(rDelC.nextDoc, rDelC.inversePatches)).toEqual(entDoc5);

    const rDelE = removeSketchEntityCommand(sketchId, 'cir-1').apply(rDelC.nextDoc);
    expect(getSketchNode(rDelE.nextDoc, sketchId)?.entities['cir-1']).toBeUndefined();
    expect(applyStatePatches(rDelE.nextDoc, rDelE.inversePatches)).toEqual(rDelC.nextDoc);

    // Rejects invalid targets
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

    // Create sketch, dimensions, circle update, and merge points
    const mDoc0 = createDocument({ idGenerator: createSeqIdGenerator() });
    const xyPlaneId = findBasePlaneId(mDoc0, 'XY');
    expect(xyPlaneId).toBeDefined();

    const rCreate = createSketchCommand({ id: 'sk-1' }).apply(mDoc0);
    expect(rCreate.nextDoc.activeSketchId).toBe('sk-1');
    const createdSketch = getSketchNode(rCreate.nextDoc, 'sk-1');
    expect(createdSketch?.planeId).toBe(xyPlaneId);
    expect(createdSketch?.name).toBe('Sketch 1');
    expect(applyStatePatches(rCreate.nextDoc, rCreate.inversePatches)).toEqual(mDoc0);

    let mDoc = rCreate.nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'p1',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'p2',
      kind: 'point',
      xMm: 40,
      yMm: 0,
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'p3',
      kind: 'point',
      xMm: 2,
      yMm: 1,
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'l2',
      kind: 'line',
      startPointId: 'p2',
      endPointId: 'p3',
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = addSketchEntityCommand('sk-1', {
      id: 'c1',
      kind: 'circle',
      centerPointId: 'p3',
      diameterMm: 10,
      construction: false,
    }).apply(mDoc).nextDoc;
    mDoc = updateSketchCircleCommand('sk-1', 'c1', 24).apply(mDoc).nextDoc;
    expect(getSketchNode(mDoc, 'sk-1')?.entities['c1']).toMatchObject({ diameterMm: 24 });

    mDoc = addSketchDimensionCommand('sk-1', {
      id: 'd-len',
      kind: 'length',
      entityIds: ['l2'],
      value: 38.01,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 4 },
    }).apply(mDoc).nextDoc;
    mDoc = addSketchDimensionCommand('sk-1', {
      id: 'd-pt',
      kind: 'distance',
      entityIds: ['p1', 'p3'],
      value: 2.24,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 4 },
    }).apply(mDoc).nextDoc;
    mDoc = updateSketchDimensionCommand('sk-1', 'd-len', { value: 40, locked: false }).apply(
      mDoc,
    ).nextDoc;
    expect(getSketchNode(mDoc, 'sk-1')?.dimensions['d-len']).toMatchObject({
      value: 40,
      locked: false,
    });

    const merged = mergeSketchPointsCommand('sk-1', 'p3', 'p1').apply(mDoc);
    const mergedSketch = getSketchNode(merged.nextDoc, 'sk-1');
    expect(mergedSketch?.entities['p3']).toBeUndefined();
    expect(mergedSketch?.entities['l2']).toMatchObject({ startPointId: 'p2', endPointId: 'p1' });
    expect(mergedSketch?.entities['c1']).toMatchObject({ centerPointId: 'p1' });
    expect(mergedSketch?.dimensions['d-pt']).toBeUndefined();
    expect(mergedSketch?.dimensions['d-len']).toBeDefined();
    expect(applyStatePatches(merged.nextDoc, merged.inversePatches)).toEqual(mDoc);

    const removedDim = removeSketchDimensionCommand('sk-1', 'd-len').apply(merged.nextDoc);
    expect(getSketchNode(removedDim.nextDoc, 'sk-1')?.dimensions['d-len']).toBeUndefined();
    expect(applyStatePatches(removedDim.nextDoc, removedDim.inversePatches)).toEqual(
      merged.nextDoc,
    );

    const constructed = setEntityConstructionCommand('sk-1', 'l1', true).apply(merged.nextDoc);
    expect(getSketchNode(constructed.nextDoc, 'sk-1')?.entities['l1']).toMatchObject({
      construction: true,
    });
    expect(applyStatePatches(constructed.nextDoc, constructed.inversePatches)).toEqual(
      merged.nextDoc,
    );

    const beforeClone = getSketchNode(constructed.nextDoc, 'sk-1');
    const beforeCount = Object.keys(beforeClone?.entities ?? {}).length;
    const store = createDocumentStore(constructed.nextDoc);
    let seq = 0;
    const cloned = buildCloneSketchEntitiesCommands(
      store.getDocument(),
      'sk-1',
      ['l1'],
      () => `copy-${String(++seq)}`,
      { x: 10, y: 10 },
    );
    expect(store.dispatchBatch('Clone line', [...cloned.commands])).toBe(true);
    const copied = Object.values(getSketchNode(store.getDocument(), 'sk-1')?.entities ?? {});
    expect(
      copied.some((entity) => entity.kind === 'point' && entity.xMm === 10 && entity.yMm === 10),
    ).toBe(true);
    expect(store.undo()).toBe('document');
    expect(Object.keys(getSketchNode(store.getDocument(), 'sk-1')?.entities ?? {})).toHaveLength(
      beforeCount,
    );
    const removed = buildDeleteSketchEntitiesCommands(constructed.nextDoc, 'sk-1', ['l1']);
    expect(removed.length).toBeGreaterThan(0);
  });

  it('applies applySketchTrimCommand atomically and reverses via inversePatches', () => {
    const base = createDocument({ idGenerator: createSeqIdGenerator() });
    const withSketch = createSketchCommand({ id: 'sk-trim' }).apply(base).nextDoc;
    const d1 = addSketchEntityCommand('sk-trim', {
      id: 'p1',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }).apply(withSketch).nextDoc;
    const d2 = addSketchEntityCommand('sk-trim', {
      id: 'p2',
      kind: 'point',
      xMm: 20,
      yMm: 0,
      construction: false,
    }).apply(d1).nextDoc;
    const d3 = addSketchEntityCommand('sk-trim', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(d2).nextDoc;

    const trimmed = applySketchTrimCommand('sk-trim', {
      addEntities: [{ id: 'pCut', kind: 'point', xMm: 10, yMm: 0, construction: false }],
      replaceLines: [{ id: 'l1', startPointId: 'p1', endPointId: 'pCut' }],
      removeEntityIds: ['p2'],
      addConstraints: [{ id: 'cCut', kind: 'coincident', entityIds: ['pCut', 'l1'] }],
    }).apply(d3);

    const sk = getSketchNode(trimmed.nextDoc, 'sk-trim');
    expect(sk?.entities['p2']).toBeUndefined();
    expect(sk?.entities['pCut']).toBeDefined();
    expect(sk?.entities['l1']?.kind === 'line' ? sk.entities['l1'].endPointId : null).toBe('pCut');
    expect(sk?.constraints['cCut']?.kind).toBe('coincident');
    expect(applyStatePatches(trimmed.nextDoc, trimmed.inversePatches)).toEqual(d3);
  });
});

describe('move commands', () => {
  it('translates a plane origin and points a sketch at another plane, both exactly undoable', () => {
    const doc = createDocument({ idGenerator: createSeqIdGenerator() });
    const xy = findBasePlaneId(doc, 'XY') ?? '';
    const xz = findBasePlaneId(doc, 'XZ') ?? '';
    const withSketch = createSketchCommand({ id: 'sk-1', planeId: xy }).apply(doc).nextDoc;
    const moved = translatePlaneCommand(xy, { x: 1, y: -2, z: 3.5 }).apply(withSketch);
    const plane = moved.nextDoc.nodes[xy];
    expect(plane?.kind === 'plane' ? plane.originMm : null).toEqual({ x: 1, y: -2, z: 3.5 });
    expect(applyStatePatches(moved.nextDoc, moved.inversePatches)).toEqual(withSketch);
    const repointed = setSketchPlaneCommand('sk-1', xz).apply(withSketch);
    expect(getSketchNode(repointed.nextDoc, 'sk-1')?.planeId).toBe(xz);
    expect(applyStatePatches(repointed.nextDoc, repointed.inversePatches)).toEqual(withSketch);
    expect(() => translatePlaneCommand('sk-1', { x: 1, y: 0, z: 0 }).apply(withSketch)).toThrow();
    expect(() => setSketchPlaneCommand('sk-1', 'sk-1').apply(withSketch)).toThrow();
  });

  it('updates Move and Split feature parameters in place with exact undo/redo', () => {
    const base = createDocument({ idGenerator: createSeqIdGenerator() });
    const compId = base.activeComponentId;
    const store = createDocumentStore(base);
    store.dispatchBatch('Seed move and split', [
      addFeatureCommand(compId, {
        id: 'mv-1',
        name: 'Move 1 · Extrude 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-1'],
        deltaMm: { x: 10, y: 0, z: 0 },
      }),
      addFeatureCommand(compId, {
        id: 'sp-1',
        name: 'Split 1',
        suppressed: false,
        kind: 'split',
        bodyId: 'ex-1',
        tool: { kind: 'plane', plane: 'YZ', offsetMm: 5 },
        keep: 'both',
      }),
    ]);
    const seeded = store.getDocument();

    expect(
      store.dispatch(
        updateMoveFeatureCommand(compId, 'mv-1', {
          deltaMm: { x: 15, y: 0, z: 5 },
          rotationDeg: { x: 0, y: 0, z: 15 },
        }),
      ),
    ).toBe(true);
    const compAfterMove = store.getDocument().nodes[compId];
    const mvAfter = compAfterMove?.kind === 'component' ? compAfterMove.features[0] : undefined;
    expect(mvAfter).toMatchObject({
      id: 'mv-1',
      kind: 'move',
      deltaMm: { x: 15, y: 0, z: 5 },
      rotationDeg: { x: 0, y: 0, z: 15 },
    });
    expect(
      store.dispatch(
        updateMoveFeatureCommand(compId, 'mv-1', {
          deltaMm: { x: 20, y: 0, z: 0 },
          rotationDeg: { x: 0, y: 0, z: 0 },
        }),
      ),
    ).toBe(true);
    const compClearedRot = store.getDocument().nodes[compId];
    const mvCleared = compClearedRot?.kind === 'component' ? compClearedRot.features[0] : undefined;
    expect(mvCleared?.kind === 'move' ? mvCleared.rotationDeg : 'bad').toBeUndefined();
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(seeded);

    expect(
      store.dispatch(
        updateSplitFeatureCommand(compId, 'sp-1', {
          bodyId: 'ex-2',
          keep: 'a',
          tool: { kind: 'plane', plane: 'XZ', offsetMm: 12 },
        }),
      ),
    ).toBe(true);
    const compAfterSplit = store.getDocument().nodes[compId];
    const spAfter = compAfterSplit?.kind === 'component' ? compAfterSplit.features[1] : undefined;
    expect(spAfter).toMatchObject({
      id: 'sp-1',
      kind: 'split',
      bodyId: 'ex-2',
      keep: 'a',
      tool: { kind: 'plane', plane: 'XZ', offsetMm: 12 },
    });
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(seeded);
    expect(() =>
      updateMoveFeatureCommand(compId, 'sp-1', { deltaMm: { x: 1, y: 0, z: 0 } }).apply(seeded),
    ).toThrow();
  });

  it('replaces features in place with single-step undo and updates construction plane/axis/point nodes', () => {
    const doc = createDocument({
      name: 'ReplaceTest',
      idGenerator: createSeqIdGenerator(),
    });
    const compId = doc.activeComponentId;
    const store = createDocumentStore(doc);
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      }),
    );
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'fil-1',
        name: 'Fillet 1',
        suppressed: false,
        kind: 'fillet',
        mode: 'fillet',
        edges: [{ featureId: 'ex-1', roleA: 'top', roleB: 'side-0' }],
        radiusMm: 2,
        tangentChain: true,
      }),
    );
    expect(
      store.dispatch(
        replaceFeatureCommand(compId, 'ex-1', {
          id: 'ex-1',
          name: 'Cut 1',
          suppressed: false,
          kind: 'cut',
          sketchId: 'sk-1',
          profileId: null,
          distanceMm: 12,
          direction: 'negative',
          targetBodyIds: ['ex-0'],
        }),
      ),
    ).toBe(true);
    const comp1 = store.getDocument().nodes[compId];
    expect(comp1?.kind === 'component' ? comp1.features[0]?.kind : null).toBe('cut');
    expect(comp1?.kind === 'component' ? comp1.features[1]?.id : null).toBe('fil-1');
    expect(store.undo()).toBe('document');
    const compUndo = store.getDocument().nodes[compId];
    expect(compUndo?.kind === 'component' ? compUndo.features[0]?.kind : null).toBe('extrude');

    store.dispatch(
      addPlaneCommand({
        id: 'pl-u',
        kind: 'plane',
        name: 'Plane 1',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: 'base-xy', offsetMm: 10 },
      }),
    );
    store.dispatch(
      addAxisCommand({
        id: 'ax-u',
        kind: 'axis',
        name: 'Axis 1',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 0 },
        direction: { x: 1, y: 0, z: 0 },
        source: { kind: 'two-points', pointA: { x: 0, y: 0, z: 0 }, pointB: { x: 20, y: 0, z: 0 } },
      }),
    );
    store.dispatch(
      addPointCommand({
        id: 'pt-u',
        kind: 'point',
        name: 'Point 1',
        parentId: compId,
        visible: true,
        locked: false,
        positionMm: { x: 5, y: 6, z: 0 },
        source: { kind: 'coordinates', positionMm: { x: 5, y: 6, z: 0 } },
      }),
    );
    expect(
      store.dispatch(
        updatePlaneCommand('pl-u', { name: 'Offset 25', originMm: { x: 0, y: 0, z: 25 } }),
      ),
    ).toBe(true);
    expect(store.dispatch(updateAxisCommand('ax-u', { direction: { x: 0, y: 1, z: 0 } }))).toBe(
      true,
    );
    expect(store.dispatch(updatePointCommand('pt-u', { positionMm: { x: 15, y: 25, z: 5 } }))).toBe(
      true,
    );
    expect(store.getDocument().nodes['pl-u']).toMatchObject({
      name: 'Offset 25',
      originMm: { z: 25 },
    });
    expect(store.getDocument().nodes['ax-u']).toMatchObject({ direction: { y: 1 } });
    expect(store.getDocument().nodes['pt-u']).toMatchObject({ positionMm: { x: 15, y: 25, z: 5 } });
    expect(store.undo()).toBe('document');
    expect(store.getDocument().nodes['pt-u']).toMatchObject({ positionMm: { x: 5, y: 6, z: 0 } });
  });
});
