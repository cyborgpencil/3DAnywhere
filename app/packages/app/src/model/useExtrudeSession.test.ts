import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  autoSendSketchTo2DCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  ensure2DFolderCommand,
  setActiveSketchCommand,
  type Feature,
} from '@3da/core';
import { findSketchForExtrude, type ExtrudeDraft } from '../../../features/extrude/src/index';
import { buildPickableProfileRegions, detectSketchProfiles } from '@3da/sketch';
import { prepareKernelInput } from './buildKernelProfiles';
import { draftMatchesFeature, pickOpenTargetSketch, toolPreviewFeature } from './useExtrudeSession';

const extrude: Feature = {
  id: 'f1',
  name: 'Extrude 1',
  suppressed: false,
  kind: 'extrude',
  sketchId: 's1',
  profileId: null,
  distanceMm: 20,
  direction: 'positive',
  thicknessMm: 0,
};

const draft: ExtrudeDraft = {
  distanceMm: 20,
  direction: 'positive',
  thicknessMm: 0,
  operation: 'add',
  sketchId: 's1',
  targetBodyIds: [],
};

describe('draftMatchesFeature (re-editing existing feature)', () => {
  it('treats an unchanged draft as a no-op so OK adds no undo step', () => {
    expect(draftMatchesFeature(draft, extrude)).toBe(true);
  });

  it('reports a change in depth, direction or thickness', () => {
    expect(draftMatchesFeature({ ...draft, distanceMm: 34 }, extrude)).toBe(false);
    expect(draftMatchesFeature({ ...draft, direction: 'symmetric' }, extrude)).toBe(false);
    expect(draftMatchesFeature({ ...draft, thicknessMm: 2 }, extrude)).toBe(false);
  });

  it('compares cut targets', () => {
    const cut: Feature = {
      id: 'f2',
      name: 'Cut 1',
      suppressed: false,
      kind: 'cut',
      sketchId: 's1',
      profileId: null,
      distanceMm: 20,
      direction: 'positive',
      thicknessMm: 0,
      targetBodyIds: ['b1'],
    };
    const cutDraft: ExtrudeDraft = { ...draft, operation: 'cut', targetBodyIds: ['b1'] };
    expect(draftMatchesFeature(cutDraft, cut)).toBe(true);
    expect(draftMatchesFeature({ ...cutDraft, targetBodyIds: ['b2'] }, cut)).toBe(false);
  });

  it('never matches a missing or non-geometry feature', () => {
    expect(draftMatchesFeature(draft, undefined)).toBe(false);
  });

  it('compares picked profileIds when regionMode is pick', () => {
    const feat: Feature = { ...extrude, profileIds: ['profile-1'] };
    const pickedDraft: ExtrudeDraft = {
      ...draft,
      regionMode: 'pick',
      profileIds: ['profile-1'],
    };
    expect(draftMatchesFeature(pickedDraft, feat)).toBe(true);
    expect(
      draftMatchesFeature({ ...pickedDraft, profileIds: ['profile-1', 'profile-2'] }, feat),
    ).toBe(false);
    expect(
      draftMatchesFeature({ ...draft, regionMode: 'all', profileIds: ['profile-1'] }, feat),
    ).toBe(false);
  });

  it('prepares a combined kernel profile for a subset of picked profileIds', () => {
    const store = createDocumentStore(createDocument());
    store.dispatchBatch('Two circles', [
      createSketchCommand({ id: 'sk-1', activate: true }),
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sk-1', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'p1',
        diameterMm: 10,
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
        id: 'c2',
        kind: 'circle',
        centerPointId: 'p2',
        diameterMm: 20,
        construction: false,
      }),
    ]);
    const pickedFeature: Feature = {
      id: 'ext-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      profileIds: ['profile-1'],
      distanceMm: 10,
      direction: 'positive',
    };
    const input = prepareKernelInput(store.getDocument(), [pickedFeature]);
    const mapped = input.features[0];
    expect(mapped?.kind).toBe('extrude');
    if (mapped?.kind !== 'extrude') return;
    expect(mapped.profileId).toBe('sk-1::pick:profile-1');
    const prof = mapped.profileId ? input.profiles[mapped.profileId] : undefined;
    expect(prof?.closed).toBe(true);
    expect(prof?.loopsMm).toHaveLength(1);
    expect(prof?.areaMm2).toBeCloseTo(Math.PI * 25, 1);
  });
});

describe('toolPreviewFeature', () => {
  it('always builds an extrude feature with id preview-tool even when operation is cut', () => {
    const cutDraft: ExtrudeDraft = {
      distanceMm: 14,
      direction: 'symmetric',
      thicknessMm: 2,
      operation: 'cut',
      sketchId: 'sk-9',
      targetBodyIds: ['body-1'],
    };
    expect(toolPreviewFeature(cutDraft)).toEqual({
      id: 'preview-tool',
      name: 'Preview Tool',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-9',
      profileId: null,
      distanceMm: 14,
      direction: 'symmetric',
      thicknessMm: 2,
    });
  });
});

describe('tool preview matches the picked profiles (regression: the ghost showed every profile)', () => {
  const base: ExtrudeDraft = {
    distanceMm: 10,
    direction: 'positive',
    operation: 'cut',
    sketchId: 'sk-1',
    targetBodyIds: [],
  };

  it('carries the picked profile ids in Pick mode and none for All closed', () => {
    const picked = { ...base, regionMode: 'pick' as const, profileIds: ['profile-2'] };
    expect(toolPreviewFeature(picked)).toMatchObject({ profileIds: ['profile-2'] });
    const all = { ...base, regionMode: 'all' as const, profileIds: ['profile-1', 'profile-2'] };
    expect(toolPreviewFeature(all)).not.toHaveProperty('profileIds');
    expect(toolPreviewFeature({ ...base, regionMode: 'pick', profileIds: [] })).not.toHaveProperty(
      'profileIds',
    );
  });

  it('builds the tool body from only the picked circle, like the applied Cut', () => {
    const store = createDocumentStore(createDocument());
    store.dispatchBatch('Two circles', [
      createSketchCommand({ id: 'sk-1', activate: true }),
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sk-1', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'p1',
        diameterMm: 10,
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
        id: 'c2',
        kind: 'circle',
        centerPointId: 'p2',
        diameterMm: 20,
        construction: false,
      }),
    ]);
    const tool = toolPreviewFeature({ ...base, regionMode: 'pick', profileIds: ['profile-1'] });
    const input = prepareKernelInput(store.getDocument(), [tool]);
    const mapped = input.features[0];
    if (mapped?.kind !== 'extrude') throw new Error('expected an extrude tool feature');
    const prof = mapped.profileId ? input.profiles[mapped.profileId] : undefined;
    expect(prof?.loopsMm).toHaveLength(1);
    expect(prof?.areaMm2).toBeCloseTo(Math.PI * 25, 1);
  });

  it('builds a nested inner hole alone or a single picked open curve in prepareKernelInput', () => {
    const store = createDocumentStore(createDocument());
    store.dispatchBatch('Nested rect + open lines', [
      createSketchCommand({ id: 'sk-mix', activate: true }),
      addSketchEntityCommand('sk-mix', {
        id: 'r0',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'r1',
        kind: 'point',
        xMm: 40,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'r2',
        kind: 'point',
        xMm: 40,
        yMm: 30,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'r3',
        kind: 'point',
        xMm: 0,
        yMm: 30,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'rl0',
        kind: 'line',
        startPointId: 'r0',
        endPointId: 'r1',
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'rl1',
        kind: 'line',
        startPointId: 'r1',
        endPointId: 'r2',
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'rl2',
        kind: 'line',
        startPointId: 'r2',
        endPointId: 'r3',
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'rl3',
        kind: 'line',
        startPointId: 'r3',
        endPointId: 'r0',
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'hc',
        kind: 'point',
        xMm: 20,
        yMm: 15,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'hcir',
        kind: 'circle',
        centerPointId: 'hc',
        diameterMm: 10,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'oa0',
        kind: 'point',
        xMm: 0,
        yMm: 50,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'oa1',
        kind: 'point',
        xMm: 30,
        yMm: 50,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'ol1',
        kind: 'line',
        startPointId: 'oa0',
        endPointId: 'oa1',
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'ob0',
        kind: 'point',
        xMm: 0,
        yMm: 60,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'ob1',
        kind: 'point',
        xMm: 10,
        yMm: 60,
        construction: false,
      }),
      addSketchEntityCommand('sk-mix', {
        id: 'ol2',
        kind: 'line',
        startPointId: 'ob0',
        endPointId: 'ob1',
        construction: false,
      }),
    ]);

    const skMix = store.getDocument().nodes['sk-mix'];
    if (skMix?.kind !== 'sketch') throw new Error('expected sketch node');
    const pickable = buildPickableProfileRegions(detectSketchProfiles(skMix).profiles);
    const holeRegion = pickable.find((r) => r.depth === 1);
    if (!holeRegion) throw new Error('expected nested depth-1 hole region');

    // Picking ONLY the nested inner hole builds ONLY the Ø10 circle (~78.5 mm^2).
    const holeTool = toolPreviewFeature({
      ...base,
      sketchId: 'sk-mix',
      regionMode: 'pick',
      profileIds: [holeRegion.outer.id],
    });
    const holeIn = prepareKernelInput(store.getDocument(), [holeTool]);
    const holeFeat = holeIn.features[0];
    if (holeFeat?.kind !== 'extrude') throw new Error('expected extrude feature');
    const holeProf = holeFeat.profileId ? holeIn.profiles[holeFeat.profileId] : undefined;
    expect(holeProf?.areaMm2).toBeCloseTo(Math.PI * 25, 1);

    // Picking ONLY curve:ol1 in Curves filter builds 1 loop of thickness 2 (~30 * 2 = 60 mm^2).
    const curveTool = toolPreviewFeature({
      ...base,
      sketchId: 'sk-mix',
      pickFilter: 'curves',
      curveIds: ['curve:ol1'],
      thicknessMm: 2,
    });
    const curveIn = prepareKernelInput(store.getDocument(), [curveTool]);
    const curveFeat = curveIn.features[0];
    if (curveFeat?.kind !== 'extrude') throw new Error('expected curve extrude feature');
    const curveProf = curveFeat.profileId ? curveIn.profiles[curveFeat.profileId] : undefined;
    expect(curveProf?.loopsMm).toHaveLength(1);
    expect(curveProf?.areaMm2).toBeCloseTo(60, 0);
  });
});

describe('2D-folder extrude sketch target resolution', () => {
  it('prefers non-empty 2D-folder Sketch 2 over blank initial Sketch 1 when no sketch is active', () => {
    const store = createDocumentStore(createDocument());
    store.dispatchBatch('Blank Sketch 1 + non-empty Sketch 2 in 2D folder', [
      createSketchCommand({ id: 'sk-blank', name: 'Sketch 1', activate: true }),
      createSketchCommand({ id: 'sk-lbracket', name: 'Sketch 2', activate: true }),
      addSketchEntityCommand('sk-lbracket', {
        id: 'p1',
        kind: 'point',
        xMm: 10,
        yMm: 10,
        construction: false,
      }),
      addSketchEntityCommand('sk-lbracket', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'p1',
        diameterMm: 20,
        construction: false,
      }),
      ensure2DFolderCommand('folder-2d'),
      autoSendSketchTo2DCommand('sk-lbracket', { folderId: 'folder-2d' }),
      setActiveSketchCommand(null),
    ]);

    const doc = store.getDocument();
    expect(findSketchForExtrude(doc, doc.activeSketchId)).toBe('sk-lbracket');
  });

  it('pickOpenTargetSketch skips blank sketchId and picks visibleExtrudableSketchIds fallback', () => {
    const picked = pickOpenTargetSketch({
      sketchId: 'sk-blank',
      visibleExtrudableSketchIds: ['sk-lbracket'],
      sketchHasProfile: (id) => id === 'sk-lbracket',
    });
    expect(picked).toBe('sk-lbracket');

    const noneReady = pickOpenTargetSketch({
      sketchId: 'sk-blank',
      visibleExtrudableSketchIds: [],
      sketchHasProfile: () => false,
    });
    expect(noneReady).toBe('sk-blank');
  });
});
