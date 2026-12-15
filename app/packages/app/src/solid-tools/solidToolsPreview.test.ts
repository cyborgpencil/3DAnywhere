import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  type BodyNode,
  type CircularPatternFeature,
  type Feature,
  type LoftFeature,
} from '@3da/core';
import {
  buildSolidExtraFeature,
  solidToolDraftFromFeature,
  type AnySolidToolsDraft,
} from './solidToolsDraftBuilders';
import { buildSolidToolBodyCommands, listSolidBodyOptions } from './solidToolsHelpers';
import { buildSolidToolPreviewFeatures, solidToolPreviewTone } from './solidToolsPreview';
import { toggleFaceList } from './useSolidToolsSession';

describe('solidToolsPreview & multi-pick round-trip', () => {
  it('replaces edited feature in-place during preview and picks tone cleanly', () => {
    const baseFeatures: Feature[] = [
      {
        id: 'ex-1',
        kind: 'extrude',
        name: 'Extrude 1',
        suppressed: false,
        sketchId: 's1',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      },
      {
        id: 'sh-1',
        kind: 'shell',
        name: 'Shell 1',
        suppressed: false,
        bodyId: 'ex-1',
        thicknessMm: 2,
        direction: 'inside',
        openFaces: [],
      },
    ];
    const editDraft: AnySolidToolsDraft = {
      kind: 'shell',
      data: {
        editingFeatureId: 'sh-1',
        bodyId: 'ex-1',
        thicknessMm: 4,
        direction: 'outside',
        openFaces: [],
        faceLabel: 'Closed',
      },
    };
    const preview = buildSolidToolPreviewFeatures(baseFeatures, editDraft);
    expect(preview).toHaveLength(2);
    expect(preview?.[1]).toMatchObject({
      id: 'sh-1',
      kind: 'shell',
      thicknessMm: 4,
      direction: 'outside',
    });
    expect(solidToolPreviewTone(editDraft)).toBe('remove');

    const invalidDraft: AnySolidToolsDraft = {
      kind: 'shell',
      data: {
        editingFeatureId: 'sh-1',
        bodyId: 'ex-1',
        thicknessMm: 0,
        direction: 'inside',
        openFaces: [],
        faceLabel: 'Closed',
      },
    };
    expect(solidToolPreviewTone(invalidDraft)).toBeNull();
  });

  it('toggles multiple faces on the same body and resets on body switch', () => {
    const f1 = {
      bodyId: 'ex-1',
      face: { kind: 'face' as const, featureId: 'ex-1', role: 'cap:end' },
      faceLabel: 'Top',
    };
    const f2 = {
      bodyId: 'ex-1',
      face: { kind: 'face' as const, featureId: 'ex-1', role: 'side:0' },
      faceLabel: 'Side 0',
    };
    const step1 = toggleFaceList([], true, f1, 'Closed (or tap face)');
    expect(step1.faces).toHaveLength(1);
    const step2 = toggleFaceList(step1.faces, true, f2, 'Closed (or tap face)');
    expect(step2.faces).toHaveLength(2);
    expect(step2.faceLabel).toBe('2 faces');
    const step3 = toggleFaceList(step2.faces, true, f1, 'Closed (or tap face)');
    expect(step3.faces).toHaveLength(1);
    const otherBody = toggleFaceList(step2.faces, false, f1, 'Closed (or tap face)');
    expect(otherBody.faces).toHaveLength(1);
  });

  it('preserves 3+ profiles on Loft feature round-trip', () => {
    const doc = createDocument({ name: 'Loft3.3da' });
    const loft: LoftFeature = {
      id: 'loft-3',
      kind: 'loft',
      name: 'Loft 1',
      suppressed: false,
      profileSketchIds: ['s1', 's2', 's3'],
      ruled: true,
      operation: 'new-body',
    };
    const draft = solidToolDraftFromFeature(doc, null, loft);
    expect(draft.kind).toBe('loft');
    if (draft.kind === 'loft') {
      expect(draft.data.profileSketchIds).toEqual(['s1', 's2', 's3']);
      const rebuilt = buildSolidExtraFeature('loft-3', [loft], draft);
      expect(rebuilt).toMatchObject({
        kind: 'loft',
        profileSketchIds: ['s1', 's2', 's3'],
        ruled: true,
      });
    }
  });

  it('filters preview meshes out of listSolidBodyOptions when live preview is active', () => {
    const base = createDocument({ name: 'BodyOpts.3da' });
    const comp = base.nodes[base.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected component');
    const doc = {
      ...base,
      nodes: {
        ...base.nodes,
        'body-1': {
          id: 'body-1',
          kind: 'body' as const,
          name: 'Body 1',
          parentId: comp.id,
          visible: true,
          locked: false,
          sourceFeatureId: 'ex-1',
        },
        'body-2': {
          id: 'body-2',
          kind: 'body' as const,
          name: 'Body 2',
          parentId: comp.id,
          visible: true,
          locked: false,
          sourceFeatureId: 'ex-2',
        },
      },
    };
    const makeMesh = (handleId: string, featureId: string | null) => ({
      handleId,
      featureId,
      mesh: {
        handleId,
        positionsMm: new Float32Array(0),
        normals: new Float32Array(0),
        indices: new Uint32Array(0),
        triangleCount: 0,
        boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } },
      },
    });
    const options = listSolidBodyOptions(doc, [
      makeMesh('h-1', 'ex-1'),
      makeMesh('h-2', 'ex-2'),
      makeMesh('h-p1', 'preview-solid-tool'),
      makeMesh('h-p2', 'preview-solid-tool.0'),
      makeMesh('preview-solid-tool', null),
    ]);
    expect(options).toEqual([
      { id: 'ex-1', label: 'Body 1' },
      { id: 'ex-2', label: 'Body 2' },
    ]);
  });

  it('creates and syncs per-instance BodyNodes for CircularPattern New bodies (feat.id.1..N-1)', () => {
    const store = createDocumentStore(createDocument({ name: 'CircNodes.3da' }));
    let seq = 1;
    const nextId = () => `n-${String(seq++)}`;
    const feat: CircularPatternFeature = {
      id: 'cp-1',
      kind: 'circular-pattern',
      name: 'Circular Pattern 1',
      suppressed: false,
      bodyId: 'ex-1',
      axis: { kind: 'base', axis: 'z' },
      count: 6,
      totalAngleDeg: 360,
      result: 'new-bodies',
    };
    const bodyNodesForPattern = (): readonly BodyNode[] =>
      Object.values(store.getDocument().nodes)
        .filter(
          (n): n is BodyNode =>
            n.kind === 'body' && Boolean(n.sourceFeatureId?.startsWith('cp-1.')),
        )
        .sort((a, b) => (a.sourceFeatureId ?? '').localeCompare(b.sourceFeatureId ?? ''));

    const createCmds = buildSolidToolBodyCommands({
      doc: store.getDocument(),
      feat,
      nextId,
      isEdit: false,
    });
    expect(createCmds).toHaveLength(5);
    store.dispatchBatch('Create circular bodies', createCmds);
    const createdNodes = bodyNodesForPattern();
    expect(createdNodes.map((n) => n.sourceFeatureId)).toEqual([
      'cp-1.1',
      'cp-1.2',
      'cp-1.3',
      'cp-1.4',
      'cp-1.5',
    ]);
    expect(createdNodes.map((n) => n.name)).toEqual([
      'Circular Pattern 1 · 1',
      'Circular Pattern 1 · 2',
      'Circular Pattern 1 · 3',
      'Circular Pattern 1 · 4',
      'Circular Pattern 1 · 5',
    ]);

    const shrinkCmds = buildSolidToolBodyCommands({
      doc: store.getDocument(),
      feat: { ...feat, count: 3 },
      nextId,
      isEdit: true,
    });
    expect(shrinkCmds).toHaveLength(3);
    store.dispatchBatch('Shrink circular bodies', shrinkCmds);
    expect(bodyNodesForPattern().map((n) => n.sourceFeatureId)).toEqual(['cp-1.1', 'cp-1.2']);

    const joinCmds = buildSolidToolBodyCommands({
      doc: store.getDocument(),
      feat: { ...feat, result: 'join' },
      nextId,
      isEdit: true,
    });
    expect(joinCmds).toHaveLength(2);
    store.dispatchBatch('Switch circular to join', joinCmds);
    expect(bodyNodesForPattern()).toHaveLength(0);
  });
});
