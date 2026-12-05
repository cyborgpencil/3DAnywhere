import { describe, expect, it } from 'vitest';
import type { Feature } from '@3da/core';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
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
