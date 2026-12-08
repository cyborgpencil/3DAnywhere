import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import {
  addFeatureCommand,
  addNodeCommand,
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  setNodeVisibilityCommand,
  type ExtrudeFeature,
  type SplitFeature,
} from '@3da/core';
import {
  createFakeKernel,
  type KernelMeshData,
  type KernelProfile2D,
  type KernelShapeSummary,
} from '@3da/kernel';
import { detectSketchEdgePaths } from '@3da/sketch';
import { validateDocumentFeatures } from '../../io/src/project/validateFeatures';
import { applyFakeSplit, FAKE_SPLIT_SKETCH_MISS_MESSAGE } from '../../kernel/src/fake/splitShape';
import { runRebuild } from '../../kernel/src/occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../../kernel/src/occt-worker/solidSession';
import {
  applyAllVisibleExtrudeDrafts,
  defaultExtrudeDraft,
} from '../../features/extrude/src/index';
import { applySplitDraft, defaultSplitDraft } from '../../features/split/src/index';
import {
  buildSurfaceKernelProfile,
  buildThinKernelProfile,
  prepareKernelInput,
} from './model/buildKernelProfiles';
import { buildOpenCurveItems } from './model/extrudeSelectionHelpers';
import { resolveDefaultSplitDraft } from './split/splitSessionHelpers';

function addClosedRectSketch(
  store: ReturnType<typeof createDocumentStore>,
  planeId: string,
  sketchId: string,
  prefix: string,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
) {
  store.dispatch(createSketchCommand({ id: sketchId, name: sketchId, planeId }));
  store.dispatch(
    addSketchEntitiesCommand(sketchId, [
      { id: `${prefix}-p1`, kind: 'point', xMm: minX, yMm: minY, construction: false },
      { id: `${prefix}-p2`, kind: 'point', xMm: maxX, yMm: minY, construction: false },
      { id: `${prefix}-p3`, kind: 'point', xMm: maxX, yMm: maxY, construction: false },
      { id: `${prefix}-p4`, kind: 'point', xMm: minX, yMm: maxY, construction: false },
      {
        id: `${prefix}-l1`,
        kind: 'line',
        startPointId: `${prefix}-p1`,
        endPointId: `${prefix}-p2`,
        construction: false,
      },
      {
        id: `${prefix}-l2`,
        kind: 'line',
        startPointId: `${prefix}-p2`,
        endPointId: `${prefix}-p3`,
        construction: false,
      },
      {
        id: `${prefix}-l3`,
        kind: 'line',
        startPointId: `${prefix}-p3`,
        endPointId: `${prefix}-p4`,
        construction: false,
      },
      {
        id: `${prefix}-l4`,
        kind: 'line',
        startPointId: `${prefix}-p4`,
        endPointId: `${prefix}-p1`,
        construction: false,
      },
    ]),
  );
}

describe('Sketch & Part batch B4 (spb-04 all sketches + edges, spb-05 Split defaults + sketch split)', () => {
  it('detectSketchEdgePaths exposes individual edges of a closed sketch for surface/thin Extrude', () => {
    const doc = createDocument({ name: 'B4 Edges' });
    const store = createDocumentStore(doc);
    const xy = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
    addClosedRectSketch(store, xy, 'sk-rect', 'r', 0, 0, 20, 10);
    const sketch = store.getDocument().nodes['sk-rect'];
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind !== 'sketch') return;

    const edgePaths = detectSketchEdgePaths(sketch);
    expect(edgePaths.map((p) => p.id)).toEqual(['r-l1', 'r-l2', 'r-l3', 'r-l4']);
    const items = buildOpenCurveItems(sketch);
    expect(items.map((i) => i.label)).toEqual(['Edge 1', 'Edge 2', 'Edge 3', 'Edge 4']);

    const surf = buildSurfaceKernelProfile(store.getDocument(), sketch, undefined, ['r-l1']);
    expect(surf?.surface).toBe(true);
    expect(surf?.openPolylinesMm).toHaveLength(1);
    const thin = buildThinKernelProfile(store.getDocument(), sketch, 2, undefined, ['r-l2']);
    expect(thin?.closed).toBe(true);
    expect(thin?.loopsMm).toHaveLength(1);
  });

  it('applyAllVisibleExtrudeDrafts extrudes separate features & hides sketches in one atomic Undo step', () => {
    let seq = 0;
    const nextId = () => `id-${String((seq += 1))}`;
    const doc = createDocument({ name: 'B4 AllVisible' });
    const store = createDocumentStore(doc);
    const xy = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
    addClosedRectSketch(store, xy, 'sk-1', 'a', -20, -10, 0, 10);
    addClosedRectSketch(store, xy, 'sk-2', 'b', 10, -10, 30, 10);

    const draft = { ...defaultExtrudeDraft('sk-1', [], false), allVisibleSketches: true };
    const applied = applyAllVisibleExtrudeDrafts(store, draft, ['sk-1', 'sk-2'], nextId);
    expect(applied?.featureIds).toHaveLength(2);
    expect(applied?.bodyIds).toHaveLength(2);

    const after = store.getDocument();
    const comp = after.nodes[after.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(
        comp.features
          .filter((f): f is ExtrudeFeature => f.kind === 'extrude')
          .map((f) => `${f.name}:${f.sketchId}`),
      ).toEqual(['Extrude 1:sk-1', 'Extrude 2:sk-2']);
    }
    expect(after.nodes['sk-1']?.visible).toBe(false);
    expect(after.nodes['sk-2']?.visible).toBe(false);

    store.undo();
    const undone = store.getDocument();
    const undoneComp = undone.nodes[undone.activeComponentId];
    expect(undoneComp?.kind === 'component' ? undoneComp.features : []).toHaveLength(0);
    expect(undone.nodes['sk-1']?.visible).toBe(true);
    expect(undone.nodes['sk-2']?.visible).toBe(true);
  });

  it('resolveDefaultSplitDraft picks planar Face -> visible closed Sketch -> Z (YZ) Axis', () => {
    const doc = createDocument({ name: 'B4 Split Defaults' });
    const store = createDocumentStore(doc);
    const xy = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
    addClosedRectSketch(store, xy, 'sk-1', 'a', -15, -15, 15, 15);
    const ext: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
      operation: 'new-body',
    };
    store.dispatchBatch('Ex 1', [
      addFeatureCommand(doc.activeComponentId, ext),
      addNodeCommand({
        id: 'body-1',
        kind: 'body',
        name: 'Body 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
      setNodeVisibilityCommand('sk-1', false),
    ]);

    const topPlane = {
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const boxMesh: KernelMeshData = {
      handleId: 'h-1',
      positionsMm: new Float32Array(),
      normals: new Float32Array(),
      indices: new Uint32Array(),
      triangleCount: 0,
      boundingBoxMm: { min: { x: -15, y: -15, z: 0 }, max: { x: 15, y: 15, z: 10 } },
      faceGroups: [
        {
          faceId: 1,
          start: 0,
          count: 2,
          planar: true,
          plane: topPlane,
        },
      ],
    };
    const bodies = [{ id: 'ex-1', name: 'Body 1', boundingBoxMm: boxMesh.boundingBoxMm }];
    const meshes = [{ handleId: 'h-1', featureId: 'ex-1', mesh: boxMesh }];
    const rebuild = {
      status: 'ok' as const,
      shapes: [
        {
          handleId: 'h-1',
          featureId: 'ex-1',
          volumeMm3: 9000,
          boundingBoxMm: boxMesh.boundingBoxMm,
          faceCount: 6,
          edgeCount: 12,
        },
      ],
      featureReports: [
        {
          featureId: 'ex-1',
          status: 'ok' as const,
          skipped: false,
          cached: false,
          handleId: 'h-1',
          volumeMm3: 9000,
          taggedFaces: [
            {
              faceId: 1,
              featureId: 'ex-1',
              role: 'top',
              plane: topPlane,
            },
          ],
        },
      ],
      rolledBackToLastGood: false,
    };

    // 1) Hidden consumed sketch & no face -> defaults to Axis Z (YZ).
    const axisDraft = resolveDefaultSplitDraft({
      doc: store.getDocument(),
      defaultBodyId: 'ex-1',
      bodies,
      selectedSolids: [],
      meshes,
      lastRebuild: rebuild,
      outlinerNodeId: null,
    });
    expect(axisDraft.toolKind).toBe('plane');
    expect(axisDraft.plane).toBe('YZ');

    // 2) Add visible closed Sketch 2 -> defaults to Sketch Split.
    addClosedRectSketch(store, xy, 'sk-2', 'b', 0, -20, 20, 20);
    const sketchDraft = resolveDefaultSplitDraft({
      doc: store.getDocument(),
      defaultBodyId: 'ex-1',
      bodies,
      selectedSolids: [],
      meshes,
      lastRebuild: rebuild,
      outlinerNodeId: null,
    });
    expect(sketchDraft.toolKind).toBe('sketch');
    expect(sketchDraft.sketchId).toBe('sk-2');

    // 3) Planar face selected -> Face wins even with a visible closed sketch.
    const faceDraft = resolveDefaultSplitDraft({
      doc: store.getDocument(),
      defaultBodyId: 'ex-1',
      bodies,
      selectedSolids: [{ kind: 'face', handleId: 'h-1', faceId: 1 }],
      meshes,
      lastRebuild: rebuild,
      outlinerNodeId: null,
    });
    expect(faceDraft.toolKind).toBe('face');
    expect(faceDraft.face).toEqual({ kind: 'face', featureId: 'ex-1', role: 'top' });
  });

  it('FakeKernel + applySplitDraft + validator execute closed-sketch Split and hide sketch', () => {
    let seq = 0;
    const nextId = () => `sp-${String((seq += 1))}`;
    const doc = createDocument({ name: 'B4 Split Sketch' });
    const store = createDocumentStore(doc);
    const xy = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
    addClosedRectSketch(store, xy, 'sk-base', 'a', -10, -10, 10, 10);
    addClosedRectSketch(store, xy, 'sk-cut', 'c', 0, -15, 15, 15);

    const ext: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-base',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
      operation: 'new-body',
    };
    store.dispatch(addFeatureCommand(doc.activeComponentId, ext));

    const applied = applySplitDraft(
      store,
      { ...defaultSplitDraft('ex-1'), toolKind: 'sketch', sketchId: 'sk-cut' },
      nextId,
    );
    expect(applied?.resultIds).toEqual(['sp-1.A', 'sp-1.B']);
    expect(store.getDocument().nodes['sk-cut']?.visible).toBe(false);

    expect(() => {
      validateDocumentFeatures(store.getDocument());
    }).not.toThrow();

    const curDoc = store.getDocument();
    const comp = curDoc.nodes[curDoc.activeComponentId];
    const splitFeat =
      comp?.kind === 'component'
        ? comp.features.find((f): f is SplitFeature => f.kind === 'split')
        : undefined;
    expect(splitFeat).toBeDefined();
    if (!splitFeat) return;

    const prepared = prepareKernelInput(curDoc, [ext, splitFeat]);
    const fake = createFakeKernel();
    const shapes: KernelShapeSummary[] = [
      {
        handleId: 'h-box',
        featureId: 'ex-1',
        volumeMm3: 4000,
        boundingBoxMm: { min: { x: -10, y: -10, z: 0 }, max: { x: 10, y: 10, z: 10 } },
        faceCount: 6,
        edgeCount: 12,
      },
    ];
    const cache = new Map<string, KernelShapeSummary>();
    const out = applyFakeSplit(splitFeat, shapes, cache, 'k1', undefined, prepared.profiles);
    expect(out.outputs).toHaveLength(2);
    expect(out.outputs[0]?.volumeMm3).toBeCloseTo(2000, 1);
    expect(out.outputs[1]?.volumeMm3).toBeCloseTo(2000, 1);
    expect(fake).toBeDefined();

    // Non-crossing sketch throws FAKE_SPLIT_SKETCH_MISS_MESSAGE.
    const missProfile: KernelProfile2D = {
      id: 'sk-miss',
      closed: true,
      boundsMm: { minX: 100, minY: 100, maxX: 110, maxY: 110 },
      areaMm2: 100,
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
      loopsMm: [
        {
          pointsMm: [
            { x: 100, y: 100 },
            { x: 110, y: 100 },
            { x: 110, y: 110 },
            { x: 100, y: 110 },
          ],
        },
      ],
    };
    const missSplit: SplitFeature = {
      ...splitFeat,
      id: 'sp-miss',
      tool: { kind: 'sketch', sketchId: 'sk-miss' },
    };
    const missInput: KernelShapeSummary[] = [
      {
        handleId: 'h-box',
        featureId: 'ex-1',
        volumeMm3: 4000,
        boundingBoxMm: { min: { x: -10, y: -10, z: 0 }, max: { x: 10, y: 10, z: 10 } },
        faceCount: 6,
        edgeCount: 12,
      },
    ];
    expect(() =>
      applyFakeSplit(missSplit, missInput, new Map(), 'k2', undefined, {
        'sk-miss': missProfile,
      }),
    ).toThrow(FAKE_SPLIT_SKETCH_MISS_MESSAGE);
  });

  it('OCCT worker runRebuild splits a solid by a closed sketch profile', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const box: KernelProfile2D = {
        id: 'sk-box',
        closed: true,
        boundsMm: { minX: -10, minY: -10, maxX: 10, maxY: 10 },
        areaMm2: 400,
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: 0, z: 1 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        loopsMm: [
          {
            pointsMm: [
              { x: -10, y: -10 },
              { x: 10, y: -10 },
              { x: 10, y: 10 },
              { x: -10, y: 10 },
            ],
          },
        ],
      };
      const cutSk: KernelProfile2D = {
        id: 'sk-cut',
        closed: true,
        boundsMm: { minX: 0, minY: -20, maxX: 20, maxY: 20 },
        areaMm2: 800,
        planeOriginMm: { x: 0, y: 0, z: 0 },
        planeNormal: { x: 0, y: 0, z: 1 },
        planeXAxis: { x: 1, y: 0, z: 0 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: -20 },
              { x: 20, y: -20 },
              { x: 20, y: 20 },
              { x: 0, y: 20 },
            ],
          },
        ],
      };
      const ext: ExtrudeFeature = {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-box',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      };
      const sp: SplitFeature = {
        id: 'sp-1',
        name: 'Split 1',
        suppressed: false,
        kind: 'split',
        bodyId: 'ex-1',
        tool: { kind: 'sketch', sketchId: 'sk-cut' },
        keep: 'both',
      };
      const res = runRebuild(session, {
        features: [ext, sp],
        profiles: { 'sk-box': box, 'sk-cut': cutSk },
      });
      expect(res.status).toBe('ok');
      expect(res.shapes).toHaveLength(2);
      const vols = res.shapes.map((s) => Math.round(s.volumeMm3)).sort((a, b) => a - b);
      expect(vols).toEqual([2000, 2000]);
    } finally {
      disposeSolidSession(session);
    }
  });
});
