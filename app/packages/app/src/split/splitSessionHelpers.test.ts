import { describe, expect, it } from 'vitest';
import { createDocument, type Feature, type SplitFeature } from '@3da/core';
import { defaultSplitDraft } from '../../../features/split/src/index';
import {
  buildSplitPanelBodies,
  buildSplitPreviewFeatureList,
  canCommitSplit,
  formatSplitHint,
  hasSplitTilt,
  readSplitPreviewVolumes,
  resolveDefaultSplitDraft,
  resolveSplitBodyPick,
  resolveSplitFacePick,
  resolveSplitPlaneVisual,
  splitDraftFromFeature,
  splitDraftMatchesFeature,
  splitPreviewSucceeded,
  splitToolIncomplete,
  splitToolPreviewTone,
  type SplittableBody,
} from './splitSessionHelpers';

const STORED: SplitFeature = {
  id: 'sp-1',
  name: 'Split 1',
  suppressed: false,
  kind: 'split',
  bodyId: 'ex-1',
  tool: { kind: 'plane', plane: 'YZ', offsetMm: 10 },
  keep: 'both',
};
const STORED_FACE: SplitFeature = {
  id: 'sp-face',
  name: 'Split 2',
  suppressed: false,
  kind: 'split',
  bodyId: 'ex-1',
  tool: { kind: 'face', face: { kind: 'face', featureId: 'ex-2', role: 'top' }, offsetMm: -2 },
  keep: 'a',
};
const STORED_BODY: SplitFeature = {
  id: 'sp-body',
  name: 'Split 3',
  suppressed: false,
  kind: 'split',
  bodyId: 'ex-1',
  tool: { kind: 'body', toolBodyId: 'ex-2' },
  keep: 'both',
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
const BOX: SplittableBody = {
  id: 'ex-1',
  name: 'Body 1',
  boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 20, z: 10 } },
};

describe('split session helpers', () => {
  it('round-trips stored Plane, Face, and Body Splits into drafts and detects edits', () => {
    const planeDraft = splitDraftFromFeature(STORED);
    expect(planeDraft).toEqual(defaultSplitDraft('ex-1', 'YZ', 10));
    expect(splitDraftMatchesFeature(planeDraft, STORED)).toBe(true);
    expect(splitDraftMatchesFeature({ ...planeDraft, offsetMm: 12 }, STORED)).toBe(false);
    expect(splitDraftMatchesFeature({ ...planeDraft, plane: 'XZ' }, STORED)).toBe(false);
    expect(splitDraftMatchesFeature({ ...planeDraft, toolKind: 'face' }, STORED)).toBe(false);

    const faceDraft = splitDraftFromFeature(STORED_FACE);
    expect(faceDraft.toolKind).toBe('face');
    expect(faceDraft.face).toEqual({ kind: 'face', featureId: 'ex-2', role: 'top' });
    expect(splitDraftMatchesFeature(faceDraft, STORED_FACE)).toBe(true);
    expect(splitDraftMatchesFeature({ ...faceDraft, offsetMm: 0 }, STORED_FACE)).toBe(false);

    const bodyDraft = splitDraftFromFeature(STORED_BODY);
    expect(bodyDraft.toolKind).toBe('body');
    expect(bodyDraft.toolBodyId).toBe('ex-2');
    expect(splitDraftMatchesFeature(bodyDraft, STORED_BODY)).toBe(true);
    expect(splitDraftMatchesFeature({ ...bodyDraft, toolBodyId: 'ex-3' }, STORED_BODY)).toBe(false);
  });

  it('appends a new preview Split, or replaces the one being re-edited keeping its id and name', () => {
    const draft = { ...defaultSplitDraft('ex-1', 'XY', 3), keep: 'a' as const };
    const added = buildSplitPreviewFeatureList([EXTRUDE], null, draft);
    expect(added).toHaveLength(2);
    expect(added[1]).toMatchObject({ id: 'preview-split', kind: 'split', keep: 'a' });
    const edited = buildSplitPreviewFeatureList([EXTRUDE, STORED], 'sp-1', draft);
    expect(edited).toHaveLength(2);
    expect(edited[1]).toMatchObject({
      id: 'sp-1',
      name: 'Split 1',
      tool: { kind: 'plane', plane: 'XY', offsetMm: 3 },
    });
  });

  it('checks completeness, hints, commit readiness, and re-edit panel bodies for all tool kinds', () => {
    const doc = createDocument();
    const faceBase = { ...defaultSplitDraft('ex-1'), toolKind: 'face' as const };
    expect(splitToolIncomplete(faceBase)).toBe(true);
    expect(canCommitSplit(faceBase, [BOX], 'ready', null, false, true)).toBe(false);
    const facePicked = {
      ...faceBase,
      face: { kind: 'face' as const, featureId: 'ex-2', role: 'top' },
      faceLabel: 'Extrude 2 · top face',
    };
    expect(splitToolIncomplete(facePicked)).toBe(false);
    expect(canCommitSplit(facePicked, [BOX], 'ready', null, false, false)).toBe(false);
    expect(canCommitSplit(facePicked, [BOX], 'ready', null, false, true)).toBe(true);
    expect(formatSplitHint(facePicked, doc)).toContain('Split body · Face · Extrude 2 · top face');

    const bodyBase = { ...defaultSplitDraft('ex-1'), toolKind: 'body' as const };
    expect(splitToolIncomplete(bodyBase)).toBe(true);
    expect(splitToolIncomplete({ ...bodyBase, toolBodyId: 'ex-1' })).toBe(true);
    expect(splitToolIncomplete({ ...bodyBase, toolBodyId: 'ex-2' })).toBe(false);
    expect(formatSplitHint({ ...bodyBase, toolBodyId: 'ex-2' }, doc)).toBe(
      'Split body · Body · ex-2',
    );

    const other: SplittableBody = { ...BOX, id: 'ex-2', name: 'Cutter' };
    const panelBodies = buildSplitPanelBodies([other], doc, 'sp-1', defaultSplitDraft('ex-1'));
    expect(panelBodies.map((b) => b.id)).toEqual(['ex-1', 'ex-2']);
  });

  it('resolves 3D face and body picks including curved and self-body guards', () => {
    const base = createDocument();
    const baseComp = base.nodes[base.activeComponentId];
    const doc =
      baseComp?.kind === 'component'
        ? {
            ...base,
            nodes: {
              ...base.nodes,
              [base.activeComponentId]: { ...baseComp, features: [EXTRUDE] },
            },
          }
        : base;
    const plane = {
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const meshes = [
      {
        handleId: 'h-1',
        featureId: 'ex-1',
        mesh: {
          faceGroups: [
            { faceId: 1, planar: true, plane },
            { faceId: 2, planar: false },
          ],
        },
      },
      { handleId: 'h-2', featureId: 'ex-2', mesh: { faceGroups: [] } },
    ] as never;
    const lastRebuild = {
      featureReports: [
        { featureId: 'ex-1', skipped: false, taggedFaces: [{ role: 'top', plane }] },
      ],
    } as never;

    expect(
      resolveSplitFacePick(doc, lastRebuild, meshes, { kind: 'face', handleId: 'h-1', faceId: 1 }),
    ).toEqual({
      status: 'ok',
      face: { kind: 'face', featureId: 'ex-1', role: 'top' },
      faceLabel: 'Extrude 1 · top face',
    });
    expect(
      resolveSplitFacePick(doc, lastRebuild, meshes, { kind: 'face', handleId: 'h-1', faceId: 2 }),
    ).toEqual({
      status: 'curved',
    });
    expect(resolveSplitBodyPick(meshes, { handleId: 'h-1' } as never, 'ex-1')).toEqual({
      status: 'same-body',
    });
    expect(resolveSplitBodyPick(meshes, { handleId: 'h-2' } as never, 'ex-1')).toEqual({
      status: 'ok',
      toolBodyId: 'ex-2',
    });
  });

  it('shows the turquoise ghost only while the preview has no error', () => {
    expect(splitToolPreviewTone(null)).toBe('add');
    expect(splitToolPreviewTone('plane does not cross the body')).toBeNull();
  });

  it('reads A and B volumes by the result feature id and reports a rolled-back miss', () => {
    const ok = {
      getLastPreviewResult: () =>
        ({
          status: 'ok',
          shapes: [
            { featureId: 'sp-1.A', volumeMm3: 4000 },
            { featureId: 'sp-1.B', volumeMm3: 2000 },
          ],
        }) as never,
    };
    expect(readSplitPreviewVolumes(ok, 'both', 'sp-1')).toEqual({
      volumes: { a: 4000, b: 2000 },
      error: null,
    });
    expect(readSplitPreviewVolumes(ok, 'a', 'sp-1').volumes).toEqual({ a: 4000, b: null });
    const miss = {
      getLastPreviewResult: () =>
        ({ status: 'rolled-back', error: { message: 'plane misses' }, shapes: [] }) as never,
    };
    expect(readSplitPreviewVolumes(miss, 'both', 'sp-1').error).toBe('plane misses');

    const consumedDownstream = {
      getLastPreviewResult: () =>
        ({
          status: 'ok',
          shapes: [{ featureId: 'fil-1', volumeMm3: 3900 }],
          featureReports: [{ featureId: 'sp-1', status: 'ok', skipped: false, volumeMm3: 4000 }],
        }) as never,
    };
    const parsedDownstream = readSplitPreviewVolumes(consumedDownstream, 'a', 'sp-1');
    expect(splitPreviewSucceeded(consumedDownstream, 'sp-1', parsedDownstream)).toBe(true);
  });

  it('keeps original and pre-split bodies when switching Body to split and excludes post-split bodies', () => {
    const base = createDocument();
    const comp = base.nodes[base.activeComponentId];
    const ex2: Feature = { ...EXTRUDE, id: 'ex-2', name: 'Extrude 2' };
    const ex3After: Feature = { ...EXTRUDE, id: 'ex-3', name: 'Extrude 3' };
    const doc =
      comp?.kind === 'component'
        ? {
            ...base,
            nodes: {
              ...base.nodes,
              [base.activeComponentId]: { ...comp, features: [EXTRUDE, ex2, STORED, ex3After] },
              'b-a': {
                id: 'b-a',
                kind: 'body' as const,
                name: 'Body 1',
                parentId: base.activeComponentId,
                visible: true,
                locked: false,
                sourceFeatureId: 'sp-1.A',
              },
            },
          }
        : base;
    const bodies: SplittableBody[] = [
      { ...BOX, id: 'sp-1.A', name: 'Body 1' },
      { ...BOX, id: 'ex-2', name: 'Body 2' },
      { ...BOX, id: 'ex-3', name: 'Body 3' },
    ];
    const switchedDraft = { ...defaultSplitDraft('ex-2', 'YZ', 10) };
    const panelBodies = buildSplitPanelBodies(bodies, doc, 'sp-1', switchedDraft);
    expect(panelBodies.map((b) => [b.id, b.name])).toEqual([
      ['ex-1', 'Body 1'],
      ['ex-2', 'Body 2'],
    ]);
  });

  it('keeps the preselected planar face body itself as targetBodyId in resolveDefaultSplitDraft', () => {
    const base = createDocument();
    const comp = base.nodes[base.activeComponentId];
    const ex2: Feature = { ...EXTRUDE, id: 'ex-2', name: 'Extrude 2' };
    const doc =
      comp?.kind === 'component'
        ? { ...base, nodes: { ...base.nodes, [comp.id]: { ...comp, features: [EXTRUDE, ex2] } } }
        : base;
    const plane = {
      originMm: { x: 0, y: 0, z: 20 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const meshes = [
      {
        handleId: 'h-1',
        featureId: 'ex-1',
        mesh: {
          boundingBoxMm: BOX.boundingBoxMm,
          faceGroups: [{ faceId: 1, planar: true, plane }],
        },
      },
      {
        handleId: 'h-2',
        featureId: 'ex-2',
        mesh: { boundingBoxMm: BOX.boundingBoxMm, faceGroups: [] },
      },
    ] as never;
    const lastRebuild = {
      featureReports: [
        { featureId: 'ex-1', skipped: false, taggedFaces: [{ role: 'cap:end', plane }] },
      ],
    } as never;
    const bodies: SplittableBody[] = [BOX, { ...BOX, id: 'ex-2', name: 'Body 2' }];
    const draft = resolveDefaultSplitDraft({
      doc,
      defaultBodyId: 'ex-2',
      bodies,
      selectedSolids: [{ kind: 'face', handleId: 'h-1', faceId: 1 }],
      meshes,
      lastRebuild,
      outlinerNodeId: null,
    });
    expect(draft.toolKind).toBe('face');
    expect(draft.bodyId).toBe('ex-1');
    expect(draft.face).toEqual({ kind: 'face', featureId: 'ex-1', role: 'cap:end' });
    expect(draft.offsetMm).toBe(0);
    expect(draft.tiltUDeg).toBe(0);
    expect(draft.tiltVDeg).toBe(0);
  });

  it('builds translucent ghost + active preview planes and tilt/commit helpers', () => {
    const base = createDocument();
    const comp = base.nodes[base.activeComponentId];
    const doc =
      comp?.kind === 'component'
        ? { ...base, nodes: { ...base.nodes, [comp.id]: { ...comp, features: [EXTRUDE] } } }
        : base;
    const lastRebuild = {
      featureReports: [
        {
          featureId: 'ex-1',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              plane: {
                originMm: { x: 10, y: 5, z: 20 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
    } as never;
    const tiltedDraft = {
      ...defaultSplitDraft('ex-1'),
      toolKind: 'face' as const,
      face: { kind: 'face' as const, featureId: 'ex-1', role: 'cap:end' },
      faceLabel: 'Extrude 1 · top face',
      offsetMm: -10,
      tiltUDeg: 15,
      tiltVDeg: 0,
    };
    expect(hasSplitTilt(tiltedDraft)).toBe(true);
    expect(canCommitSplit(tiltedDraft, [BOX], 'ready', null, false, false)).toBe(false);
    expect(canCommitSplit(tiltedDraft, [BOX], 'ready', null, false, true)).toBe(true);

    const visual = resolveSplitPlaneVisual({
      doc,
      lastRebuild,
      bodies: [BOX],
      draft: tiltedDraft,
      previewOk: false,
    });
    expect(visual).not.toBeNull();
    expect(visual?.midpointOffsetMm).toBeCloseTo(-15, 5);
    expect(visual?.previewPlanes.map((p) => p.id)).toEqual([
      'split-face-origin-ghost',
      'split-plane-active',
    ]);
    expect(visual?.previewPlanes[1]?.tintColor).toBe(0xff8a3d);
  });
});
