import { describe, expect, it } from 'vitest';
import {
  addAxisCommand,
  addFeatureCommand,
  addImageCommand,
  addNodeCommand,
  addPlaneCommand,
  addPointCommand,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  setActiveSketchCommand,
  type BodyNode,
  type ImageNode,
  type SketchNode,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  boolGroupRowId,
  collectOutlinerParentMap,
  featureBodyRowId,
  paramBodyRowId,
  paramGroupRowId,
  solidBodyRowId,
} from '../../../features/3d-view/src/outliner';
import {
  collectAncestorContainerIds,
  expandOutlinerRowTargets,
  findSolidForOutlinerBody,
  findSolidsForOutlinerRow,
  projectSelectedIdsToVisibleRows,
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

  it('resolves parametric objects, booleans, split, mesh, construct, and collapsed-parent highlights across all types', () => {
    const store = createDocumentStore(createDocument({ name: 'AllTypesSync' }));
    const compId = store.getDocument().activeComponentId;

    // Parametric Enclosure, L-Bracket, and Case with Inserts
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'inst-enc',
        definitionId: 'parametric-enclosure',
        name: 'Parametric Enclosure',
        componentId: compId,
        values: { W: 200, D: 150, H: 150 },
        updatedAt: 1,
        planes: [],
        sketches: [
          {
            id: 'sk-e',
            name: 'Enc Sketch',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 200, h: 150 }],
          },
        ],
        features: [
          { id: 'f-e-bot', name: 'Bottom Panel', op: 'new', sketchId: 'sk-e', distanceMm: 18 },
          {
            id: 'f-e-cut',
            name: 'Fan Cutout',
            op: 'cut',
            sketchId: 'sk-e',
            distanceMm: 18,
            targetFeatureId: 'f-e-bot',
          },
          { id: 'f-e-top', name: 'Top Panel', op: 'new', sketchId: 'sk-e', distanceMm: 18 },
        ],
      }),
    );
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'inst-brk',
        definitionId: 'l-bracket',
        name: 'L-Bracket',
        componentId: compId,
        values: { legA: 40, legB: 40 },
        updatedAt: 2,
        planes: [],
        sketches: [
          { id: 'sk-b', name: 'Brk Sketch', planeId: null, rects: [{ x: 0, y: 0, w: 40, h: 5 }] },
        ],
        features: [
          { id: 'f-brk', name: 'Bracket Body', op: 'new', sketchId: 'sk-b', distanceMm: 20 },
        ],
      }),
    );
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'inst-case',
        definitionId: 'case-with-inserts',
        name: 'Case with Inserts',
        componentId: compId,
        values: { L: 100, W: 80, H: 40 },
        updatedAt: 3,
        planes: [],
        sketches: [
          {
            id: 'sk-c',
            name: 'Case Sketch',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 100, h: 80 }],
          },
        ],
        features: [
          { id: 'f-case', name: 'Case Body', op: 'new', sketchId: 'sk-c', distanceMm: 40 },
        ],
      }),
    );

    // Extrude, Boolean, Split, Mesh, Folder, Plane, Axis, Point
    store.dispatchBatch('Add remaining object types', [
      addNodeCommand({
        id: 'folder-g',
        kind: 'folder',
        name: 'Group G',
        parentId: compId,
        visible: true,
        locked: false,
        childIds: [],
      }),
      addNodeCommand(makeBody('b-ex', 'folder-g', 'ex-raw')),
      addNodeCommand(makeBody('b-bool-1', compId, 'ex-u1')),
      addNodeCommand(makeBody('b-bool-2', compId, 'ex-u2')),
      addFeatureCommand(compId, {
        id: 'bool-u',
        kind: 'boolean',
        name: 'Boolean 1',
        suppressed: false,
        operation: 'union',
        targetBodyId: 'ex-u1',
        toolBodyIds: ['ex-u2'],
        keepTools: false,
      }),
      addNodeCommand(makeBody('b-split-a', compId, 'sp-1.A')),
      addNodeCommand({
        id: 'b-mesh-only',
        kind: 'body',
        name: 'Mesh Body',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
      addPlaneCommand({
        id: 'pl-off',
        kind: 'plane',
        name: 'Offset Plane',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: 'pl-xy', offsetMm: 10 },
      }),
      addAxisCommand({
        id: 'ax-1',
        kind: 'axis',
        name: 'Axis 1',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 0 },
        direction: { x: 0, y: 0, z: 1 },
      }),
      addPointCommand({
        id: 'pt-1',
        kind: 'point',
        name: 'Point 1',
        parentId: compId,
        visible: true,
        locked: false,
        positionMm: { x: 5, y: 5, z: 0 },
      }),
    ]);

    const doc = store.getDocument();
    const solids: WorldSolidMesh[] = [
      makeSolid('h-e-bot', 'f-e-cut'),
      makeSolid('h-e-top', 'f-e-top'),
      makeSolid('h-brk', 'f-brk'),
      makeSolid('h-case', 'f-case'),
      makeSolid('h-ex', 'ex-raw', 'b-ex'),
      makeSolid('h-bool', 'ex-u1', 'b-bool-1'),
      makeSolid('h-split', 'sp-1.A', 'b-split-a'),
      makeSolid('mesh:b-mesh-only', null, 'b-mesh-only'),
    ];

    const resolved = resolveViewportSelectedOutlinerIds({
      doc,
      solids,
      selectedSolids: [
        { kind: 'face', handleId: 'h-e-bot', faceId: 0 },
        { kind: 'body', handleId: 'h-brk' },
        { kind: 'body', handleId: 'h-case' },
        { kind: 'body', handleId: 'h-ex' },
        { kind: 'body', handleId: 'h-bool' },
        { kind: 'body', handleId: 'h-split' },
        { kind: 'body', handleId: 'mesh:b-mesh-only' },
      ],
    });

    const encBotSlot = paramBodyRowId('inst-enc', 'f-e-bot');
    const brkSlot = paramBodyRowId('inst-brk', 'f-brk');
    const caseSlot = paramBodyRowId('inst-case', 'f-case');
    expect(resolved).toEqual([
      encBotSlot,
      brkSlot,
      caseSlot,
      'b-ex',
      'b-bool-1',
      'b-split-a',
      'b-mesh-only',
    ]);

    // When combos/folders are collapsed, selection projects onto collapsed parents without forced expand.
    const parentMap = collectOutlinerParentMap(doc, solids);
    const collapsed = new Set<string>([
      paramGroupRowId('inst-enc'),
      paramGroupRowId('inst-brk'),
      paramGroupRowId('inst-case'),
      boolGroupRowId('bool-u'),
      'folder-g',
    ]);
    expect(projectSelectedIdsToVisibleRows(parentMap, collapsed, resolved)).toEqual([
      paramGroupRowId('inst-enc'),
      paramGroupRowId('inst-brk'),
      paramGroupRowId('inst-case'),
      'folder-g',
      boolGroupRowId('bool-u'),
      'b-split-a',
      'b-mesh-only',
    ]);

    // Clicking combo/parent rows in Outliner resolves all descendant viewport solids.
    expect(
      findSolidsForOutlinerRow(doc, solids, paramGroupRowId('inst-enc')).map((s) => s.handleId),
    ).toEqual(['h-e-bot', 'h-e-top']);
    expect(findSolidsForOutlinerRow(doc, solids, encBotSlot).map((s) => s.handleId)).toEqual([
      'h-e-bot',
    ]);
    expect(
      findSolidsForOutlinerRow(doc, solids, boolGroupRowId('bool-u')).map((s) => s.handleId),
    ).toEqual(['h-bool']);
    expect(findSolidsForOutlinerRow(doc, solids, 'folder-g').map((s) => s.handleId)).toEqual([
      'h-ex',
    ]);
    expect(findSolidsForOutlinerRow(doc, solids, 'pl-off')).toEqual([]);
    expect(findSolidsForOutlinerRow(doc, solids, 'ax-1')).toEqual([]);
    expect(findSolidsForOutlinerRow(doc, solids, 'pt-1')).toEqual([]);
  });

  it('syncs selection between viewport solids and reconciled feat-body / solid-body Outliner rows', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    store.dispatch(
      addFeatureCommand(compId, {
        id: 'ext-disc-only',
        name: 'Disc 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-disc',
        profileId: null,
        distanceMm: 5,
        direction: 'positive',
        operation: 'new-body',
      }),
    );
    const doc = store.getDocument();
    const solids: WorldSolidMesh[] = [
      makeSolid('h-disc-only', 'ext-disc-only'),
      makeSolid('h-solid-only', null),
    ];
    expect(
      resolveViewportSelectedOutlinerIds({
        doc,
        solids,
        selectedSolids: [
          { kind: 'body', handleId: 'h-disc-only' },
          { kind: 'face', handleId: 'h-solid-only', faceId: 1 },
        ],
      }),
    ).toEqual([featureBodyRowId('ext-disc-only'), solidBodyRowId('h-solid-only')]);

    expect(
      findSolidsForOutlinerRow(doc, solids, featureBodyRowId('ext-disc-only')).map(
        (s) => s.handleId,
      ),
    ).toEqual(['h-disc-only']);
    expect(
      findSolidsForOutlinerRow(doc, solids, solidBodyRowId('h-solid-only')).map((s) => s.handleId),
    ).toEqual(['h-solid-only']);
  });

  it('expands visible, hidden, group, and multi-select Outliner targets without unhiding', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add mixed group and hidden targets', [
      addNodeCommand({
        id: 'folder-mix',
        kind: 'folder',
        name: 'Mixed Group',
        parentId: compId,
        visible: true,
        locked: false,
        childIds: [],
      }),
      addNodeCommand(makeBody('b-vis', 'folder-mix', 'f-vis')),
      addNodeCommand({
        ...makeBody('b-hid', 'folder-mix', 'f-hid'),
        visible: false,
      }),
      addNodeCommand({
        id: 'sk-hid',
        kind: 'sketch',
        name: 'Hidden Sketch',
        parentId: 'folder-mix',
        visible: false,
        locked: false,
        planeId: 'pl-xy',
        entities: {},
        dimensions: {},
        constraints: {},
      } satisfies SketchNode),
      addPlaneCommand({
        id: 'pl-hid',
        kind: 'plane',
        name: 'Hidden Plane',
        parentId: compId,
        visible: false,
        locked: false,
        originMm: { x: 0, y: 0, z: 15 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: 'pl-xy', offsetMm: 15 },
      }),
    ]);

    const doc = store.getDocument();
    const sVis = makeSolid('h-vis', 'f-vis', 'b-vis');
    const sHid = makeSolid('h-hid', 'f-hid', 'b-hid');
    const allSolids = [sVis, sHid];
    const visibleSolids = [sVis];

    // Direct hidden body -> ghost-outlined without unhiding
    const directHidden = expandOutlinerRowTargets(doc, allSolids, visibleSolids, ['b-hid']);
    expect(directHidden.visibleSolids).toEqual([]);
    expect(directHidden.hiddenSolids.map((s) => s.handleId)).toEqual(['h-hid']);
    expect(directHidden.hiddenRowIds).toEqual(['b-hid']);
    expect(directHidden.lookAtNodeIds).toEqual(['b-hid']);

    // Mixed group expands to all descendants: outlines visible and ghost-outlines hidden
    const groupExpanded = expandOutlinerRowTargets(doc, allSolids, visibleSolids, ['folder-mix']);
    expect(groupExpanded.visibleSolids.map((s) => s.handleId)).toEqual(['h-vis']);
    expect(groupExpanded.hiddenSolids.map((s) => s.handleId)).toEqual(['h-hid']);
    expect(groupExpanded.hiddenSketchIds).toEqual(['sk-hid']);
    expect(groupExpanded.visibleSketchIds).toEqual([]);
    expect(groupExpanded.expandedRowIds).toContain('b-vis');
    expect(groupExpanded.expandedRowIds).toContain('b-hid');
    expect(groupExpanded.expandedRowIds).toContain('sk-hid');

    // Multi-select combining hidden plane + visible body keeps both
    const multi = expandOutlinerRowTargets(doc, allSolids, visibleSolids, ['b-vis', 'pl-hid']);
    expect(multi.visibleSolids.map((s) => s.handleId)).toEqual(['h-vis']);
    expect(multi.hiddenConstructIds).toEqual(['pl-hid']);
    expect(multi.hiddenRowIds).toContain('pl-hid');
  });

  it('collects visible and hidden reference image IDs across direct rows and containers', () => {
    const store = createDocumentStore(createDocument({ name: 'ImageTargetsTest' }));
    const makeImg = (id: string, visible: boolean): ImageNode => ({
      id,
      kind: 'image',
      name: `Image ${id}`,
      parentId: 'img-folder',
      visible,
      locked: false,
      fileName: `${id}.png`,
      mime: 'image/png',
      byteLength: 8,
      pixelWidth: 100,
      pixelHeight: 50,
      mmPerPixel: null,
      placement: {
        planeSource: { kind: 'base', plane: 'XY' },
        originMm: { x: 0, y: 0, z: 0 },
        rotationDeg: 0,
        offsetMm: 0,
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      opacity: 0.6,
    });
    store.dispatchBatch('Add images', [
      addImageCommand(makeImg('img-v', true), 'img-folder'),
      addImageCommand(makeImg('img-h', false), 'img-folder'),
    ]);
    const doc = store.getDocument();
    const expanded = expandOutlinerRowTargets(doc, [], [], ['img-v', 'img-h']);
    expect(expanded.visibleImageIds).toEqual(['img-v']);
    expect(expanded.hiddenImageIds).toEqual(['img-h']);
    expect(expanded.hiddenRowIds).toContain('img-h');
  });
});
