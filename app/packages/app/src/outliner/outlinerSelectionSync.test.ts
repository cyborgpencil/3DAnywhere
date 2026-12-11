import { describe, expect, it } from 'vitest';
import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  setActiveSketchCommand,
  type BodyNode,
  type SketchNode,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  collectAncestorContainerIds,
  findSolidForOutlinerBody,
  resolveViewportSelectedOutlinerIds,
} from './outlinerSelectionSync';

function makeSolid(handleId: string, featureId: string | null, bodyId?: string): WorldSolidMesh {
  return {
    handleId,
    featureId,
    ...(bodyId ? { bodyId } : {}),
    mesh: {
      positionsMm: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
    },
  };
}

function makeBody(id: string, parentId: string, sourceFeatureId: string | null): BodyNode {
  return {
    id,
    kind: 'body',
    name: `Body ${id}`,
    parentId,
    visible: true,
    locked: false,
    sourceFeatureId,
  };
}

function makeSketch(id: string, parentId: string): SketchNode {
  return {
    id,
    kind: 'sketch',
    name: `Sketch ${id}`,
    parentId,
    visible: true,
    locked: false,
    planeId: 'plane-xy',
    entities: {},
    dimensions: {},
    constraints: {},
  };
}

describe('outlinerSelectionSync', () => {
  it('resolves body, face, edge, vertex, mesh, and ghost sketch refs in selection order without duplicates', () => {
    const store = createDocumentStore(createDocument({ name: 'SyncTest' }));
    const compId = store.getDocument().activeComponentId;
    const sketchId = 'sk-1';
    store.dispatchBatch('Add bodies and sketch', [
      addNodeCommand(makeSketch(sketchId, compId)),
      addNodeCommand(makeBody('b-1', compId, 'ex-1')),
      addNodeCommand(makeBody('b-2', compId, 'ex-2')),
      addNodeCommand(makeBody('b-mesh', compId, null)),
    ]);
    const doc = store.getDocument();
    const solids: WorldSolidMesh[] = [
      makeSolid('solid-ex-1', 'ex-1', 'b-1'),
      makeSolid('solid-ex-2', 'ex-2'),
      makeSolid('mesh:b-mesh', null, 'b-mesh'),
    ];

    const ids = resolveViewportSelectedOutlinerIds({
      doc,
      solids,
      selectedSolids: [
        { kind: 'face', handleId: 'solid-ex-1', faceId: 2 },
        { kind: 'edge', handleId: 'solid-ex-1', edgeId: 4 },
        { kind: 'body', handleId: 'solid-ex-2' },
        { kind: 'vertex', handleId: 'mesh:b-mesh', vertexId: 0 },
        { kind: 'sketch', handleId: `sketch:${sketchId}`, sketchId },
      ],
      pickedSketchIds: new Set([sketchId, 'missing-sk']),
    });

    expect(ids).toEqual(['b-1', 'b-2', 'b-mesh', sketchId]);
  });

  it('includes activeSketchId when sketch entities are selected', () => {
    const store = createDocumentStore(createDocument({ name: 'SketchSyncTest' }));
    const compId = store.getDocument().activeComponentId;
    const sketchId = 'sk-active';
    store.dispatchBatch('Add active sketch', [
      addNodeCommand(makeSketch(sketchId, compId)),
      setActiveSketchCommand(sketchId),
    ]);
    const doc = store.getDocument();

    expect(
      resolveViewportSelectedOutlinerIds({
        doc,
        solids: [],
        selectedSolids: [],
        sketchEntityIds: ['line-1'],
      }),
    ).toEqual([sketchId]);

    expect(
      resolveViewportSelectedOutlinerIds({
        doc,
        solids: [],
        selectedSolids: [],
        sketchEntityIds: [],
      }),
    ).toEqual([]);
  });

  it('finds the render solid for a body node by bodyId, sourceFeatureId, or mesh handle', () => {
    const store = createDocumentStore(createDocument({ name: 'FindSolidTest' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add bodies', [
      addNodeCommand(makeBody('b-1', compId, 'ex-1')),
      addNodeCommand(makeBody('b-2', compId, 'ex-2')),
      addNodeCommand(makeBody('b-mesh', compId, null)),
    ]);
    const doc = store.getDocument();
    const s1 = makeSolid('h-1', 'ex-1', 'b-1');
    const s2 = makeSolid('h-2', 'ex-2');
    const sMesh = makeSolid('mesh:b-mesh', null);
    const solids = [s1, s2, sMesh];

    expect(findSolidForOutlinerBody(doc, solids, 'b-1')).toBe(s1);
    expect(findSolidForOutlinerBody(doc, solids, 'b-2')).toBe(s2);
    expect(findSolidForOutlinerBody(doc, solids, 'b-mesh')).toBe(sMesh);
    expect(findSolidForOutlinerBody(doc, solids, 'unknown')).toBeUndefined();
  });

  it('collects ancestor container IDs safely', () => {
    const store = createDocumentStore(createDocument({ name: 'AncestorsTest' }));
    const rootId = store.getDocument().rootAssemblyId;
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add folder and body', [
      addNodeCommand({
        id: 'folder-1',
        kind: 'folder',
        name: 'Group',
        parentId: compId,
        visible: true,
        locked: false,
        childIds: [],
      }),
      addNodeCommand(makeBody('b-1', 'folder-1', 'ex-1')),
    ]);
    const doc = store.getDocument();
    const ancestors = collectAncestorContainerIds(doc, ['b-1']);

    expect(ancestors.has('folder-1')).toBe(true);
    expect(ancestors.has(compId)).toBe(true);
    expect(ancestors.has(rootId)).toBe(true);
    expect(ancestors.has('b-1')).toBe(false);
  });
});
