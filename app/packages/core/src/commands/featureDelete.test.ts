import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  addPlaneCommand,
  buildDeleteFeatureCommands,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findDependentFeatures,
  removeParametricObjectCommand,
  renameFeatureCommand,
  renameParametricObjectCommand,
  setRollbackCommand,
  type BodyNode,
  type ExtrudeFeature,
  type FilletFeature,
  type HoleFeature,
  type MoveFeature,
  type PlaneNode,
  type ProjectDocument,
} from '../index';

function setupBaseDoc(): {
  readonly doc: ProjectDocument;
  readonly componentId: string;
  readonly store: ReturnType<typeof createDocumentStore>;
} {
  const doc = createDocument();
  const store = createDocumentStore(doc);
  return { doc: store.getDocument(), componentId: doc.activeComponentId, store };
}

function makeExtrude(
  id: string,
  name: string,
  sketchId = 'sk-1',
  targetBodyIds?: string[],
): ExtrudeFeature {
  return {
    id,
    kind: 'extrude',
    name,
    suppressed: false,
    sketchId,
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
    operation: targetBodyIds ? 'join' : 'new-body',
    ...(targetBodyIds ? { targetBodyIds } : {}),
  };
}

function makeHole(id: string, name: string, faceFeatureId: string): HoleFeature {
  return {
    id,
    kind: 'hole',
    name,
    suppressed: false,
    face: { kind: 'face', featureId: faceFeatureId, role: 'top' },
    pointsMm: [{ x: 0, y: 0 }],
    holeType: 'simple',
    diameterMm: 5,
    depth: 'through',
  };
}

function makeFillet(id: string, name: string, featureId: string): FilletFeature {
  return {
    id,
    kind: 'fillet',
    name,
    suppressed: false,
    mode: 'fillet',
    edges: [{ featureId, roleA: 'top', roleB: 'side-0' }],
    radiusMm: 1.5,
    tangentChain: false,
  };
}

function makeMove(id: string, name: string, targetIds: string[]): MoveFeature {
  return {
    id,
    kind: 'move',
    name,
    suppressed: false,
    targetKind: 'solid',
    targetIds,
    deltaMm: { x: 10, y: 0, z: 0 },
  };
}

describe('renameFeatureCommand & renameParametricObjectCommand', () => {
  it('renames a feature and matching owned BodyNode in one undoable step', () => {
    const { store, componentId } = setupBaseDoc();
    store.dispatch(addFeatureCommand(componentId, makeExtrude('ex-1', 'Extrude 1')));
    const body: BodyNode = {
      id: 'body-1',
      kind: 'body',
      name: 'Extrude 1',
      parentId: componentId,
      visible: true,
      locked: false,
      sourceFeatureId: 'ex-1',
    };
    store.dispatch(addNodeCommand(body));

    expect(store.dispatch(renameFeatureCommand(componentId, 'ex-1', 'Base Plate'))).toBe(true);
    const updated = store.getDocument();
    const comp = updated.nodes[componentId];
    expect(comp?.kind === 'component' && comp.features[0]?.name).toBe('Base Plate');
    expect(updated.nodes['body-1']?.name).toBe('Base Plate');

    store.undo();
    const undone = store.getDocument();
    const undoneComp = undone.nodes[componentId];
    expect(undoneComp?.kind === 'component' && undoneComp.features[0]?.name).toBe('Extrude 1');
    expect(undone.nodes['body-1']?.name).toBe('Extrude 1');

    store.redo();
    const redoneComp = store.getDocument().nodes[componentId];
    expect(redoneComp?.kind === 'component' && redoneComp.features[0]?.name).toBe('Base Plate');
  });

  it('rejects empty names', () => {
    const { store, componentId } = setupBaseDoc();
    store.dispatch(addFeatureCommand(componentId, makeExtrude('ex-1', 'Extrude 1')));
    expect(() => store.dispatch(renameFeatureCommand(componentId, 'ex-1', '   '))).toThrow(
      /cannot be empty/i,
    );
    expect(() => store.dispatch(renameParametricObjectCommand('p-1', '   '))).toThrow(
      /cannot be empty/i,
    );
  });
});

describe('findDependentFeatures', () => {
  it('detects direct and transitive downstream dependencies including face-hosted sketches', () => {
    const { store, componentId } = setupBaseDoc();
    store.dispatch(addFeatureCommand(componentId, makeExtrude('ex-1', 'Extrude 1')));
    store.dispatch(addFeatureCommand(componentId, makeHole('ho-1', 'Hole 1', 'ex-1')));
    store.dispatch(addFeatureCommand(componentId, makeFillet('fi-1', 'Fillet 1', 'ho-1')));
    const facePlane: PlaneNode = {
      id: 'pl-face',
      kind: 'plane',
      name: 'Face Plane',
      parentId: componentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'face', featureId: 'ex-1', role: 'top' },
    };
    store.dispatch(addPlaneCommand(facePlane));
    store.dispatch(
      createSketchCommand({
        id: 'sk-face',
        name: 'Face Sketch',
        parentId: componentId,
        planeId: 'pl-face',
      }),
    );
    store.dispatch(addFeatureCommand(componentId, makeExtrude('ex-2', 'Extrude 2', 'sk-face')));
    store.dispatch(addFeatureCommand(componentId, makeMove('mv-1', 'Move 1', ['ex-2'])));
    store.dispatch(
      addFeatureCommand(componentId, makeExtrude('ex-indep', 'Extrude Indep', 'sk-1')),
    );

    const doc = store.getDocument();
    const depsFromEx1 = findDependentFeatures(doc, componentId, ['ex-1']);
    expect(depsFromEx1.map((d) => d.id)).toEqual(['ho-1', 'fi-1', 'ex-2', 'mv-1']);

    const patHoleDoc: ProjectDocument = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [componentId]: {
          ...(doc.nodes[componentId] as Extract<
            ProjectDocument['nodes'][string],
            { kind: 'component' }
          >),
          features: [
            ...(
              doc.nodes[componentId] as Extract<
                ProjectDocument['nodes'][string],
                { kind: 'component' }
              >
            ).features,
            {
              id: 'pat-feat-1',
              name: 'Pattern 1',
              suppressed: false,
              kind: 'linear-pattern',
              targetKind: 'features',
              featureIds: ['ho-1'],
              bodyId: 'ex-1',
              direction: { kind: 'base', axis: 'x' },
              count: 3,
              distanceMode: 'spacing',
              distanceMm: 10,
              result: 'join',
            },
          ],
        },
      },
    };
    expect(findDependentFeatures(patHoleDoc, componentId, ['ho-1']).map((d) => d.id)).toContain(
      'pat-feat-1',
    );

    const depsFromIndep = findDependentFeatures(doc, componentId, ['ex-indep']);
    expect(depsFromIndep).toEqual([]);
  });
});

describe('buildDeleteFeatureCommands', () => {
  it('deletes a feature, removes its owned BodyNode, adjusts rollback, and restores cleanly on Undo/Redo', () => {
    const { store, componentId } = setupBaseDoc();
    store.dispatch(addFeatureCommand(componentId, makeExtrude('ex-1', 'Extrude 1')));
    store.dispatch(
      addNodeCommand({
        id: 'body-1',
        kind: 'body',
        name: 'Extrude 1',
        parentId: componentId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
    );
    store.dispatch(addFeatureCommand(componentId, makeHole('ho-1', 'Hole 1', 'ex-1')));
    store.dispatch(setRollbackCommand(componentId, { mode: 'after', featureId: 'ho-1' }));

    const cmds = buildDeleteFeatureCommands(store.getDocument(), componentId, 'ho-1');
    expect(cmds.length).toBeGreaterThanOrEqual(2);
    expect(store.dispatchBatch('Delete Hole 1', cmds)).toBe(true);

    let comp = store.getDocument().nodes[componentId];
    expect(comp?.kind === 'component' && comp.features.map((f) => f.id)).toEqual(['ex-1']);
    expect(comp?.kind === 'component' && comp.rollback).toEqual({
      mode: 'after',
      featureId: 'ex-1',
    });

    store.undo();
    comp = store.getDocument().nodes[componentId];
    expect(comp?.kind === 'component' && comp.features.map((f) => f.id)).toEqual(['ex-1', 'ho-1']);
    expect(comp?.kind === 'component' && comp.rollback).toEqual({
      mode: 'after',
      featureId: 'ho-1',
    });

    store.redo();
    comp = store.getDocument().nodes[componentId];
    expect(comp?.kind === 'component' && comp.features.map((f) => f.id)).toEqual(['ex-1']);

    // Now delete Extrude 1 and confirm body-1 goes too + rollback shifts to 'start'
    const exCmds = buildDeleteFeatureCommands(store.getDocument(), componentId, 'ex-1');
    expect(store.dispatchBatch('Delete Extrude 1', exCmds)).toBe(true);
    const afterExDel = store.getDocument();
    expect(afterExDel.nodes['body-1']).toBeUndefined();
    const afterComp = afterExDel.nodes[componentId];
    expect(afterComp?.kind === 'component' && afterComp.features).toEqual([]);
    expect(afterComp?.kind === 'component' && afterComp.rollback).toEqual({ mode: 'start' });

    store.undo();
    expect(store.getDocument().nodes['body-1']).toBeDefined();
    const restoredComp = store.getDocument().nodes[componentId];
    expect(restoredComp?.kind === 'component' && restoredComp.features.map((f) => f.id)).toEqual([
      'ex-1',
    ]);
  });

  it('prunes ownedFeatureIds on parametric instances when one feature is deleted', () => {
    const base = createDocument();
    const compId = base.activeComponentId;
    const doc: ProjectDocument = {
      ...base,
      parametricObjects: [
        {
          id: 'inst-1',
          definitionId: 'l-bracket',
          name: 'L-Bracket 1',
          values: {},
          componentId: compId,
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: ['f-a', 'f-b'],
          updatedAt: Date.now(),
        },
      ],
    };
    const store = createDocumentStore(doc);
    store.dispatch(addFeatureCommand(compId, makeExtrude('f-a', 'Leg A')));
    store.dispatch(addFeatureCommand(compId, makeExtrude('f-b', 'Leg B')));

    const cmds = buildDeleteFeatureCommands(store.getDocument(), compId, 'f-a');
    expect(store.dispatchBatch('Delete Leg A', cmds)).toBe(true);
    expect(store.getDocument().parametricObjects?.[0]?.ownedFeatureIds).toEqual(['f-b']);

    // Unused import smoke check for removeParametricObjectCommand stays linked
    expect(typeof removeParametricObjectCommand).toBe('function');
  });

  it('finds downstream Move/Hole dependents on dotted LinearPattern copy ids', () => {
    const { componentId, store } = setupBaseDoc();
    store.dispatchBatch('Pattern + downstream move on copy', [
      addFeatureCommand(componentId, makeExtrude('ex-1', 'Extrude 1')),
      addFeatureCommand(componentId, {
        id: 'pat-1',
        kind: 'linear-pattern',
        name: 'Pattern 1',
        suppressed: false,
        bodyId: 'ex-1',
        direction: { kind: 'base', axis: 'x' },
        count: 3,
        distanceMode: 'spacing',
        distanceMm: 40,
        result: 'new-bodies',
      }),
      addFeatureCommand(componentId, {
        id: 'mv-copy',
        kind: 'move',
        name: 'Move Copy',
        suppressed: false,
        targetKind: 'solid',
        targetIds: ['pat-1.1'],
        deltaMm: { x: 0, y: 10, z: 0 },
      }),
    ]);
    const deps = findDependentFeatures(store.getDocument(), componentId, ['pat-1']);
    expect(deps.map((d) => d.id)).toEqual(['mv-copy']);
  });
});
