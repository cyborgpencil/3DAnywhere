import { describe, expect, it } from 'vitest';
import { createDocument, type Feature, type LoftFeature } from '@3da/core';
import {
  buildSolidExtraFeature,
  solidToolDraftFromFeature,
  type AnySolidToolsDraft,
} from './solidToolsDraftBuilders';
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
});
