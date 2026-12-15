import { afterEach, describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  resetFeatureFlags,
  setFeatureFlagOverride,
  setNodeVisibilityCommand,
  type ProjectDocument,
} from '@3da/core';
import { applyHoleDraft } from '../../../features/hole/src/applyHole';
import type { HoleDraft, HoleFacePlane } from '../../../features/hole/src/types';
import {
  listExtrudableSketchOptions,
  listExtrudeTargetBodyOptions,
  resolveDefaultExtrudeTargetBodyId,
} from './extrudeSketchOptions';
import {
  extractHoleSketchPoints,
  isSelectionRefShown,
  resolveSelectedPartSketchId,
  sketchSelectionRef,
  toWorldSolids,
} from './partSketchInput';
import { createInitialSolidToolDraft } from '../solid-tools/solidToolsHelpers';

function buildSketchFixture(): ProjectDocument {
  const store = createDocumentStore(createDocument());
  store.dispatchBatch('Setup sketches', [
    createSketchCommand({ id: 'sk-1', activate: false }),
    addSketchEntityCommand('sk-1', {
      id: 'p1',
      kind: 'point',
      xMm: 10,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p2',
      kind: 'point',
      xMm: 30,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'c1',
      kind: 'circle',
      centerPointId: 'p2',
      diameterMm: 12,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p3',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p4',
      kind: 'point',
      xMm: 5,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p3',
      endPointId: 'p4',
      construction: false,
    }),
    createSketchCommand({ id: 'sk-2', activate: false }),
    addSketchEntityCommand('sk-2', {
      id: 'p5',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-2', {
      id: 'c2',
      kind: 'circle',
      centerPointId: 'p5',
      diameterMm: 8,
      construction: false,
    }),
  ]);
  return store.getDocument();
}

describe('partSketchInput (Item 11)', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('resolves selected sketch in Part mode only when partSketchInputs flag is enabled', () => {
    const doc = buildSketchFixture();
    setFeatureFlagOverride('partSketchInputs', false);
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [sketchSelectionRef('sk-2')],
      }),
    ).toBeNull();

    setFeatureFlagOverride('partSketchInputs', true);
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [sketchSelectionRef('sk-2')],
        outlinerNodeId: 'sk-1',
      }),
    ).toBe('sk-2');
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [],
        pickedSketchIds: new Set(['sk-1']),
      }),
    ).toBe('sk-1');
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [],
        outlinerNodeId: 'sk-2',
      }),
    ).toBe('sk-2');
  });

  it('extracts standalone points and circle centers for Hole placement', () => {
    const doc = buildSketchFixture();
    const xyPlane: HoleFacePlane = {
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const pts = extractHoleSketchPoints(doc, 'sk-1', xyPlane);
    expect(pts).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 0 },
    ]);
  });

  it('auto-hides only the consumed sketch on applyHoleDraft OK', () => {
    setFeatureFlagOverride('partSketchInputs', true);
    const store = createDocumentStore(buildSketchFixture());
    const draft: HoleDraft = {
      face: { kind: 'face', featureId: 'ext-1', role: 'top' },
      targetBodyId: 'ext-1',
      faceLabel: 'Extrude 1 · Top',
      facePlane: {
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      pointsMm: [{ x: 10, y: 20 }],
      holeType: 'simple',
      diameterMm: 6,
      depthMode: 'through',
      distanceDepthMm: 10,
      counterboreDiameterMm: 10,
      counterboreDepthMm: 4,
      countersinkDiameterMm: 10,
      countersinkAngleDeg: 90,
      consumedSketchId: 'sk-1',
    };
    let seq = 1;
    const applied = applyHoleDraft(store, draft, () => `id-${String((seq += 1))}`);
    expect(applied).not.toBeNull();
    const after = store.getDocument();
    expect(after.nodes['sk-1']?.visible).toBe(false);
    expect(after.nodes['sk-2']?.visible).toBe(true);
  });

  it('lists hidden sketches for Extrude when flag is on and prioritizes selected sketch for Sweep/Loft', () => {
    const store = createDocumentStore(buildSketchFixture());
    store.dispatch(setNodeVisibilityCommand('sk-1', false));
    const doc = store.getDocument();

    setFeatureFlagOverride('partSketchInputs', false);
    expect(listExtrudableSketchOptions(doc).map((o) => o.id)).toEqual(['sk-2']);

    setFeatureFlagOverride('partSketchInputs', true);
    const opts = listExtrudableSketchOptions(doc);
    expect(opts.map((o) => o.id)).toEqual(['sk-1', 'sk-2']);
    expect(opts[0]?.label).toContain('(hidden)');

    const sweepDraft = createInitialSolidToolDraft({
      kind: 'sweep',
      doc,
      built: null,
      meshes: [],
      selectedSolids: [sketchSelectionRef('sk-2')],
    });
    expect(sweepDraft.kind).toBe('sweep');
    if (sweepDraft.kind === 'sweep') {
      expect(sweepDraft.data.profileSketchId).toBe('sk-2');
      expect(sweepDraft.data.pathSketchId).toBe('sk-1');
    }
  });

  it('hides solids through feature lineage (Move) and unmaterialized component visibility', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Seed extrude + move + body', [
      addFeatureCommand(compId, {
        id: 'ex-1',
        kind: 'extrude',
        name: 'Extrude 1',
        suppressed: false,
        sketchId: 'sk-1',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
        operation: 'new-body',
      }),
      addNodeCommand({
        id: 'b-1',
        kind: 'body',
        name: 'Body 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
      addFeatureCommand(compId, {
        id: 'mv-1',
        kind: 'move',
        name: 'Move 1',
        suppressed: false,
        targetKind: 'solid',
        targetIds: ['ex-1'],
        deltaMm: { x: 5, y: 0, z: 0 },
      }),
    ]);
    const mesh = {
      handleId: 'h-mv',
      positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
      boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 0 } },
    };
    const views = [{ handleId: 'h-mv', featureId: 'mv-1', mesh }];

    expect(toWorldSolids(store.getDocument(), views, false, [])).toHaveLength(1);
    expect(
      isSelectionRefShown(
        store.getDocument(),
        {
          kind: 'body',
          handleId: 'h-mv',
        },
        views,
      ),
    ).toBe(true);

    // Hiding Body 1 hides the Move-modified solid view & selection ref.
    store.dispatch(setNodeVisibilityCommand('b-1', false));
    expect(toWorldSolids(store.getDocument(), views, false, [])).toHaveLength(0);
    expect(
      isSelectionRefShown(
        store.getDocument(),
        {
          kind: 'body',
          handleId: 'h-mv',
        },
        views,
      ),
    ).toBe(false);

    // Show body back, then hide parent component: hidden via ancestor even for unmaterialized features.
    store.dispatch(setNodeVisibilityCommand('b-1', true));
    store.dispatch(setNodeVisibilityCommand(compId, false));
    expect(toWorldSolids(store.getDocument(), views, false, [])).toHaveLength(0);
  });

  it('lists non-preview Extrude target body options and defaults to host face owner', () => {
    const store = createDocumentStore(createDocument());
    const doc = store.getDocument();
    const compId = doc.activeComponentId;
    store.dispatchBatch('Two bodies + face sketch', [
      addNodeCommand({
        id: 'body-1',
        kind: 'body',
        name: 'Base',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
      addNodeCommand({
        id: 'body-2',
        kind: 'body',
        name: 'Bracket',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-2',
      }),
      addNodeCommand({
        id: 'pl-face',
        kind: 'plane',
        name: 'Face Plane',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      }),
      createSketchCommand({ id: 'sk-face', planeId: 'pl-face', activate: false }),
      createSketchCommand({ id: 'sk-base', activate: false }),
    ]);
    const latestDoc = store.getDocument();
    const opts = listExtrudeTargetBodyOptions(
      latestDoc,
      [],
      [
        { handleId: 'h1', featureId: 'ex-1' },
        { handleId: 'h2', featureId: 'ex-2' },
        { handleId: 'preview-extrude', featureId: 'preview-extrude' },
      ],
      null,
    );
    expect(opts).toEqual([
      { id: 'ex-1', label: 'Base' },
      { id: 'ex-2', label: 'Bracket' },
    ]);
    expect(resolveDefaultExtrudeTargetBodyId(latestDoc, 'sk-face', opts)).toBe('ex-1');
    expect(resolveDefaultExtrudeTargetBodyId(latestDoc, 'sk-base', opts)).toBe('ex-2');
  });
});
