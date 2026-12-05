import { describe, expect, it } from 'vitest';
import type { Feature, HoleFeature } from '@3da/core';
import { HOLE_DEFAULTS } from '../../../features/hole/src/manifest';
import type { HoleDraft } from '../../../features/hole/src/index';
import {
  buildHolePreviewFeatureList,
  holeDraftMatchesFeature,
  holeToolPreviewTone,
} from './holeSessionHelpers';

const FACE = { kind: 'face' as const, featureId: 'ex-1', role: 'cap:end' };

function draft(patch: Partial<HoleDraft> = {}): HoleDraft {
  return {
    face: FACE,
    targetBodyId: 'ex-1',
    faceLabel: 'Top',
    facePlane: null,
    pointsMm: [{ x: 1, y: 2 }],
    holeType: 'simple',
    diameterMm: HOLE_DEFAULTS.diameterMm,
    depthMode: 'through',
    distanceDepthMm: HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: HOLE_DEFAULTS.countersinkAngleDeg,
    ...patch,
  };
}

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

const STORED: HoleFeature = {
  id: 'hole-1',
  name: 'Hole 1',
  suppressed: false,
  kind: 'hole',
  face: FACE,
  targetBodyId: 'ex-1',
  pointsMm: [{ x: 1, y: 2 }],
  holeType: 'simple',
  diameterMm: HOLE_DEFAULTS.diameterMm,
  depth: 'through',
};

describe('holeSessionHelpers (panel v2)', () => {
  it('adds the draft Hole after the features, or replaces the edited row keeping its id and name', () => {
    const added = buildHolePreviewFeatureList([EXTRUDE, STORED], null, draft());
    expect(added.map((f) => f.id)).toEqual(['ex-1', 'hole-1', 'preview-hole']);

    const edited = buildHolePreviewFeatureList(
      [EXTRUDE, STORED],
      'hole-1',
      draft({ diameterMm: 9 }),
    );
    expect(edited).toHaveLength(2);
    expect(edited[1]).toMatchObject({ id: 'hole-1', name: 'Hole 1', kind: 'hole', diameterMm: 9 });
  });

  it('previews the whole body (add tone) only while the draft is valid', () => {
    expect(holeToolPreviewTone(null)).toBeNull();
    expect(holeToolPreviewTone(draft({ pointsMm: [] }))).toBeNull();
    expect(holeToolPreviewTone(draft({ diameterMm: 0 }))).toBeNull();
    expect(holeToolPreviewTone(draft())).toBe('add');
  });

  it('recognises an unchanged re-edit so OK adds no undo step', () => {
    expect(holeDraftMatchesFeature(draft(), STORED)).toBe(true);
    // a stored Hole without targetBodyId falls back to the face feature
    const noTarget: HoleFeature = { ...STORED, targetBodyId: undefined };
    expect(holeDraftMatchesFeature(draft({ targetBodyId: null }), noTarget)).toBe(true);
    expect(holeDraftMatchesFeature(draft({ diameterMm: 7 }), STORED)).toBe(false);
    expect(holeDraftMatchesFeature(draft({ pointsMm: [{ x: 1, y: 3 }] }), STORED)).toBe(false);
    expect(
      holeDraftMatchesFeature(draft({ depthMode: 'distance', distanceDepthMm: 5 }), STORED),
    ).toBe(false);
    expect(holeDraftMatchesFeature(draft(), EXTRUDE)).toBe(false);
    expect(holeDraftMatchesFeature(draft(), undefined)).toBe(false);
  });
});
