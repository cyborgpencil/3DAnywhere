import { describe, expect, it } from 'vitest';
import type { Feature, SplitFeature } from '@3da/core';
import {
  buildSplitPreviewFeatureList,
  readSplitPreviewVolumes,
  splitDraftFromFeature,
  splitDraftMatchesFeature,
  splitToolPreviewTone,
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

describe('split session helpers', () => {
  it('round-trips a stored Split into a draft and detects an unchanged re-edit', () => {
    const draft = splitDraftFromFeature(STORED);
    expect(draft).toEqual({ bodyId: 'ex-1', plane: 'YZ', offsetMm: 10, keep: 'both' });
    expect(splitDraftMatchesFeature(draft, STORED)).toBe(true);
    expect(splitDraftMatchesFeature({ ...draft, offsetMm: 12 }, STORED)).toBe(false);
    expect(splitDraftMatchesFeature({ ...draft, plane: 'XZ' }, STORED)).toBe(false);
  });

  it('appends a new preview Split, or replaces the one being re-edited keeping its id and name', () => {
    const draft = { bodyId: 'ex-1', plane: 'XY' as const, offsetMm: 3, keep: 'a' as const };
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
  });
});
