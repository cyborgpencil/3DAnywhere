import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type Feature,
} from '@3da/core';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { prepareKernelInput } from './buildKernelProfiles';
import { draftMatchesFeature, toolPreviewFeature } from './useExtrudeSession';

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
});
