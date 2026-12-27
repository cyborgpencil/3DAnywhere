import {
  addFeatureCommand,
  addMeshBodyCommand,
  addNodeCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  createId,
  duplicateNodeCommand,
  type BodyNode,
  type ExtrudeFeature,
  type NodeId,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  BOOLEAN_FEATURE_MANIFEST,
  applyBodyPick,
  applyBooleanDraft,
  canApplyBooleanDraft,
  clearTargetBody,
  defaultBooleanDraft,
  draftFromBooleanFeature,
  removeToolBody,
} from './index';
import { collectAvailableBodies, isHybridBooleanDraft } from './booleanSessionHelpers';

function setupTwoBodyStore() {
  const doc = createDocument({ name: 'Bool.3da' });
  let counter = 0;
  const nextId = (): NodeId => `bool-test-${String((counter += 1))}-${createId().slice(0, 6)}`;
  const store = createDocumentStore(doc);
  const compId = doc.activeComponentId;

  const makeExtrude = (featId: NodeId, name: string): ExtrudeFeature => ({
    id: featId,
    name,
    suppressed: false,
    kind: 'extrude',
    sketchId: 'sk-1',
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
  });
  const makeBody = (id: NodeId, name: string, sourceFeatureId: NodeId): BodyNode => ({
    id,
    kind: 'body',
    name,
    parentId: compId,
    visible: true,
    locked: false,
    sourceFeatureId,
  });

  store.dispatch(addFeatureCommand(compId, makeExtrude('ex-1', 'Extrude 1')));
  store.dispatch(addNodeCommand(makeBody('b-1', 'Body 1', 'ex-1')));
  store.dispatch(addFeatureCommand(compId, makeExtrude('ex-2', 'Extrude 2')));
  store.dispatch(addNodeCommand(makeBody('b-2', 'Body 2', 'ex-2')));
  return { store, nextId, compId };
}

describe('Boolean feature manifest and draft helpers', () => {
  it('exposes the Part-mode rail manifest and B shortcut', () => {
    expect(BOOLEAN_FEATURE_MANIFEST.id).toBe('part.boolean');
    expect(BOOLEAN_FEATURE_MANIFEST.label).toBe('Boolean');
    expect(BOOLEAN_FEATURE_MANIFEST.modes).toEqual(['model']);
    expect(BOOLEAN_FEATURE_MANIFEST.key.key).toBe('b');
    expect(BOOLEAN_FEATURE_MANIFEST.disabledReason).toBe('Boolean: needs two bodies');
  });

  it('populates default drafts from preselected bodies and keeps target disjoint from tools', () => {
    expect(defaultBooleanDraft([], ['ex-1', 'ex-2'])).toEqual({
      operation: 'union',
      targetBodyId: null,
      toolBodyIds: [],
      keepTools: false,
    });
    expect(defaultBooleanDraft(['ex-1'], ['ex-1', 'ex-2'])).toEqual({
      operation: 'union',
      targetBodyId: 'ex-1',
      toolBodyIds: [],
      keepTools: false,
    });
    expect(defaultBooleanDraft(['ex-2', 'ex-1', 'ex-2'], ['ex-1', 'ex-2'])).toEqual({
      operation: 'union',
      targetBodyId: 'ex-2',
      toolBodyIds: ['ex-1'],
      keepTools: false,
    });

    let draft = defaultBooleanDraft([], ['ex-1', 'ex-2', 'ex-3']);
    expect(canApplyBooleanDraft(draft)).toBe(false);

    draft = applyBodyPick(draft, 'ex-1', 'auto');
    expect(draft.targetBodyId).toBe('ex-1');
    expect(canApplyBooleanDraft(draft)).toBe(false);

    draft = applyBodyPick(draft, 'ex-1', 'tool');
    expect(draft.toolBodyIds).toEqual([]);

    draft = applyBodyPick(draft, 'ex-2', 'auto');
    draft = applyBodyPick(draft, 'ex-2', 'tool');
    draft = applyBodyPick(draft, 'ex-3', 'tool');
    expect(draft.toolBodyIds).toEqual(['ex-2', 'ex-3']);
    expect(canApplyBooleanDraft(draft)).toBe(true);

    draft = applyBodyPick(draft, 'ex-2', 'target');
    expect(draft.targetBodyId).toBe('ex-2');
    expect(draft.toolBodyIds).toEqual(['ex-3']);

    draft = removeToolBody(draft, 'ex-3');
    expect(canApplyBooleanDraft(draft)).toBe(false);
    draft = clearTargetBody(draft);
    expect(draft.targetBodyId).toBeNull();
  });
});

describe('Boolean document command and undo/redo', () => {
  it('adds Boolean 1 in one undo step and supports edit and duplicate remapping', () => {
    const { store, nextId, compId } = setupTwoBodyStore();
    const beforeDoc = store.getDocument();

    const applied = applyBooleanDraft(
      store,
      { operation: 'subtract', targetBodyId: 'ex-1', toolBodyIds: ['ex-2'], keepTools: true },
      nextId,
    );
    expect(applied?.name).toBe('Boolean 1');
    const compAfterAdd = store.getDocument().nodes[compId];
    const features = compAfterAdd?.kind === 'component' ? compAfterAdd.features : [];
    expect(features).toHaveLength(3);
    expect(features[2]).toMatchObject({
      name: 'Boolean 1',
      kind: 'boolean',
      operation: 'subtract',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-2'],
      keepTools: true,
    });

    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeDoc);

    expect(store.redo()).toBe('document');
    const compAfterRedo = store.getDocument().nodes[compId];
    const boolFeat = compAfterRedo?.kind === 'component' ? compAfterRedo.features[2] : undefined;
    expect(boolFeat?.kind).toBe('boolean');
    if (boolFeat?.kind !== 'boolean') return;

    const editDraft = {
      ...draftFromBooleanFeature(boolFeat),
      operation: 'intersect' as const,
      keepTools: false,
    };
    const edited = applyBooleanDraft(store, editDraft, nextId, boolFeat.id);
    expect(edited?.featureId).toBe(boolFeat.id);
    const compAfterEdit = store.getDocument().nodes[compId];
    const updatedFeat = compAfterEdit?.kind === 'component' ? compAfterEdit.features[2] : undefined;
    expect(updatedFeat).toMatchObject({ operation: 'intersect', keepTools: false });

    expect(store.undo()).toBe('document');
    const compUndoEdit = store.getDocument().nodes[compId];
    expect(compUndoEdit?.kind === 'component' ? compUndoEdit.features[2] : undefined).toMatchObject(
      { operation: 'subtract', keepTools: true },
    );

    const dupOk = store.dispatch(duplicateNodeCommand(compId, nextId));
    expect(dupOk).toBe(true);
    const nodesList = Object.values(store.getDocument().nodes);
    const clonedComp = nodesList.find((n) => n.kind === 'component' && n.id !== compId);
    expect(clonedComp?.kind).toBe('component');
    if (clonedComp?.kind === 'component') {
      const clonedBool = clonedComp.features[2];
      expect(clonedBool?.kind).toBe('boolean');
      if (clonedBool?.kind === 'boolean') {
        expect(clonedBool.targetBodyId).toBe(clonedComp.features[0]?.id);
        expect(clonedBool.toolBodyIds).toEqual([clonedComp.features[1]?.id]);
      }
    }
  });

  it('includes mesh bodies and reconstructed scans and classifies hybrid Boolean drafts', () => {
    const { store, compId, nextId } = setupTwoBodyStore();
    const meshId = nextId();
    store.dispatch(
      addMeshBodyCommand({
        id: meshId,
        kind: 'body',
        name: 'Scanned Patch',
        parentId: compId,
        visible: true,
        locked: false,
        geometry: 'mesh',
        meshRef: { id: 'm1', version: 1 },
        sourceKind: 'converted',
        sourceFeatureId: null,
      }),
    );
    const scanId = nextId();
    store.dispatch(
      addScanNodeCommand({
        id: scanId,
        kind: 'scan',
        name: 'Collar Scan',
        parentId: compId,
        visible: true,
        locked: false,
        fileName: 'collar.stl',
        format: 'stl',
        sourceUnits: 'mm',
        pointCount: 100,
        displayedPointCount: 100,
        hasNormals: true,
        hasColors: false,
        triangleCount: 120,
        boundsMm: { minX: -10, minY: -10, maxX: 10, maxY: 10, minZ: 0, maxZ: 10 },
        cropBoxMm: null,
        outlierSigma: null,
        decimationTargetFaces: null,
        reconstructed: true,
        byteLength: 5000,
      }),
    );
    const doc = store.getDocument();
    const comp = doc.nodes[compId];
    const features = comp?.kind === 'component' ? comp.features : [];
    const f0 = features[0];
    const f1 = features[1];
    if (!f0 || !f1) throw new Error('Expected two extrude features');
    const bodies = collectAvailableBodies(
      doc,
      features,
      [],
      {
        status: 'ok',
        rolledBackToLastGood: false,
        shapes: [
          {
            handleId: 'h1',
            featureId: f0.id,
            volumeMm3: 1000,
            faceCount: 6,
            edgeCount: 12,
            boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 10, z: 10 } },
          },
          {
            handleId: 'h2',
            featureId: f1.id,
            volumeMm3: 800,
            faceCount: 6,
            edgeCount: 12,
            boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 8, y: 10, z: 10 } },
          },
        ],
        featureReports: [],
      },
      null,
    );

    expect(bodies.find((b) => b.featureId === f0.id)?.bodyKind).toBe('brep');
    expect(bodies.find((b) => b.featureId === `mesh:${meshId}`)?.bodyKind).toBe('mesh');
    expect(bodies.find((b) => b.featureId === `scan:${scanId}`)?.bodyKind).toBe('scan');

    expect(
      isHybridBooleanDraft(
        {
          operation: 'union',
          targetBodyId: f0.id,
          toolBodyIds: [f1.id],
          keepTools: false,
          clearanceMm: 0,
        },
        bodies,
      ),
    ).toBe(false);
    expect(
      isHybridBooleanDraft(
        {
          operation: 'subtract',
          targetBodyId: f0.id,
          toolBodyIds: [f1.id],
          keepTools: false,
          clearanceMm: 0.25,
        },
        bodies,
      ),
    ).toBe(true);
    expect(
      isHybridBooleanDraft(
        {
          operation: 'union',
          targetBodyId: f0.id,
          toolBodyIds: [`mesh:${meshId}`],
          keepTools: false,
        },
        bodies,
      ),
    ).toBe(true);
    expect(
      isHybridBooleanDraft(
        {
          operation: 'subtract',
          targetBodyId: f0.id,
          toolBodyIds: [`scan:${scanId}`],
          keepTools: true,
        },
        bodies,
      ),
    ).toBe(true);
  });
});
