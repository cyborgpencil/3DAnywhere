import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  createDocument,
  createDocumentStore,
  type Feature,
  type HoleFeature,
  type LinearPatternFeature,
} from '@3da/core';
import { defaultPatternDraft } from '../../../features/pattern/src/index';
import {
  buildPatternPreviewFeatureList,
  canCommitPattern,
  formatPatternHint,
  listPatternableFeatures,
  patternDraftFromFeature,
  patternDraftMatchesFeature,
  readPatternPreviewResult,
  resolveDefaultFeatureSeed,
  resolvePatternEdgePick,
  resolvePatternFacePick,
} from './patternSessionHelpers';

const STORED: LinearPatternFeature = {
  id: 'pat-1',
  name: 'Pattern 1',
  suppressed: false,
  kind: 'linear-pattern',
  bodyId: 'ex-1',
  direction: { kind: 'base', axis: 'y', flip: true },
  count: 4,
  distanceMode: 'spacing',
  distanceMm: 20,
  result: 'join',
};

const EXTRUDE: Feature = {
  id: 'ex-1',
  name: 'Extrude 1',
  suppressed: false,
  kind: 'extrude',
  sketchId: 'sk-1',
  profileId: null,
  distanceMm: 10,
  direction: 'positive',
};

describe('pattern session helpers', () => {
  it('round-trips a LinearPatternFeature draft and detects edits', () => {
    const draft = patternDraftFromFeature(STORED);
    expect(draft).toMatchObject({
      bodyId: 'ex-1',
      axis: 'y',
      flip: true,
      count: 4,
      distanceMm: 20,
    });
    expect(patternDraftMatchesFeature(draft, STORED)).toBe(true);
    expect(patternDraftMatchesFeature({ ...draft, count: 5 }, STORED)).toBe(false);
    expect(patternDraftMatchesFeature({ ...draft, flip: false }, STORED)).toBe(false);
  });

  it('caps live preview copies at 20 while preserving total span in total mode', () => {
    const huge = {
      ...defaultPatternDraft('ex-1'),
      count: 100,
      distanceMode: 'total' as const,
      distanceMm: 990,
    };
    const previewList = buildPatternPreviewFeatureList([EXTRUDE], null, huge);
    expect(previewList).toHaveLength(2);
    expect(previewList[1]).toMatchObject({ kind: 'linear-pattern', count: 20, distanceMm: 190 });
    expect(formatPatternHint(huge, createDocument())).toContain('previewing 20');
  });

  it('extracts straight edge direction and rejects curved edges', () => {
    const doc = createDocument();
    const meshes = [
      {
        handleId: 'h-1',
        featureId: 'ex-1',
        mesh: {
          edgePositionsMm: new Float32Array([
            0, 0, 0, 10, 0, 0, 10, 0, 0, 20, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0,
          ]),
          edgeGroups: [
            { edgeId: 1, start: 0, count: 4 },
            { edgeId: 2, start: 4, count: 4 },
          ],
        },
      },
    ] as never;
    expect(
      resolvePatternEdgePick(doc, meshes, { kind: 'edge', handleId: 'h-1', edgeId: 1 }),
    ).toEqual({
      status: 'ok',
      dir: { x: 1, y: 0, z: 0 },
      label: 'ex-1 · Edge',
    });
    expect(
      resolvePatternEdgePick(doc, meshes, { kind: 'edge', handleId: 'h-1', edgeId: 2 }),
    ).toEqual({
      status: 'curved',
    });
  });

  it('reads preview warnings/errors and gates commit readiness', () => {
    const warnCtrl = {
      getLastPreviewResult: () =>
        ({
          status: 'ok',
          featureReports: [
            { featureId: 'preview-pattern', status: 'warning', message: 'Compound' },
          ],
        }) as never,
    };
    expect(readPatternPreviewResult(warnCtrl, 'preview-pattern')).toEqual({
      ok: true,
      warning: 'Compound',
      error: null,
    });
    expect(canCommitPattern(defaultPatternDraft('ex-1'), 'ready', null, true)).toBe(true);
    expect(
      canCommitPattern({ ...defaultPatternDraft('ex-1'), count: 1 }, 'ready', null, true),
    ).toBe(false);
  });

  it('lists patternable upstream features, resolves face-normal circular pick, and caps grid preview', () => {
    const store = createDocumentStore(createDocument());
    const compId = store.getDocument().activeComponentId;
    const hole: HoleFeature = {
      id: 'ho-1',
      name: 'Hole 1',
      suppressed: false,
      kind: 'hole',
      face: { kind: 'face', featureId: 'ex-1', role: 'top' },
      targetBodyId: 'ex-1',
      pointsMm: [{ x: 10, y: 10 }],
      holeType: 'simple',
      diameterMm: 6,
      depth: 'through',
    };
    store.dispatchBatch('Seed', [
      addFeatureCommand(compId, EXTRUDE),
      addNodeCommand({
        id: 'b-1',
        kind: 'body',
        name: 'Body 1',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      }),
      addFeatureCommand(compId, hole),
    ]);
    const doc = store.getDocument();
    const meshes = [{ handleId: 'h-1', featureId: 'ex-1', mesh: {} }] as never;
    const shapes = [
      {
        handleId: 'h-1',
        featureId: 'ex-1',
        faces: [
          {
            faceId: 7,
            planar: true,
            role: 'top',
            plane: {
              originMm: { x: 20, y: 20, z: 10 },
              normal: { x: 0, y: 0, z: 1 },
              xAxis: { x: 1, y: 0, z: 0 },
            },
          },
        ],
      },
    ] as never;

    const patternable = listPatternableFeatures(doc, meshes);
    expect(patternable).toEqual([
      { id: 'ho-1', name: 'Hole 1', badge: 'Hole', hostBodyId: 'ex-1' },
    ]);
    expect(resolveDefaultFeatureSeed(patternable, 'ho-1')?.id).toBe('ho-1');
    expect(
      resolvePatternFacePick(doc, meshes, shapes, { kind: 'face', handleId: 'h-1', faceId: 7 }),
    ).toEqual({
      status: 'ok',
      originMm: { x: 20, y: 20, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      uDir: { x: 1, y: 0, z: 0 },
      vDir: { x: 0, y: 1, z: 0 },
      label: 'Body 1 · top',
    });

    const circFeat: LinearPatternFeature = {
      ...STORED,
      direction: { kind: 'base', axis: 'z', flip: false },
      targetKind: 'features',
      featureIds: ['ho-1'],
      arrangement: 'circular',
      circularAxis: { kind: 'base', axis: 'z' },
      totalAngleDeg: 360,
      angleMode: 'total',
      centerMode: 'body-center',
    };
    const circDraft = patternDraftFromFeature(circFeat);
    expect(patternDraftMatchesFeature(circDraft, circFeat)).toBe(true);
    expect(formatPatternHint(circDraft, doc)).toContain('Circular pattern · Hole 1 × 4 (360°)');
  });
});
