import { describe, expect, it } from 'vitest';
import { createDocument, type Feature, type LinearPatternFeature } from '@3da/core';
import { defaultPatternDraft } from '../../../features/pattern/src/index';
import {
  buildPatternPreviewFeatureList,
  canCommitPattern,
  formatPatternHint,
  patternDraftFromFeature,
  patternDraftMatchesFeature,
  readPatternPreviewResult,
  resolvePatternEdgePick,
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
});
