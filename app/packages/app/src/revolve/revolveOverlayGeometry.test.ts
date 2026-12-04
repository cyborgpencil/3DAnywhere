import { describe, expect, it } from 'vitest';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import {
  revolveAngleText,
  revolveAxisSegment,
  revolveAxisText,
  revolveFallbackAnchor,
} from './revolveOverlayGeometry';

const base: RevolveDraft = {
  sketchId: 's1',
  profileId: 'p1',
  axis: { kind: 'base', axis: 'y' },
  angleMode: 'full',
  angleDeg: 360,
  angle2Deg: 90,
  flip: false,
  operation: 'new-body',
  targetBodyIds: [],
};

function body(min: [number, number, number], max: [number, number, number]): BodyMeshView {
  return {
    handleId: 'h',
    featureId: null,
    mesh: {
      boundingBoxMm: {
        min: { x: min[0], y: min[1], z: min[2] },
        max: { x: max[0], y: max[1], z: max[2] },
      },
    },
  } as unknown as BodyMeshView;
}

describe('revolve canvas overlay geometry (frame solid-10)', () => {
  it('formats the angle pill for each angle mode', () => {
    expect(revolveAngleText(base)).toBe('360.00° · Full');
    expect(revolveAngleText({ ...base, angleMode: 'one-side', angleDeg: 180 })).toBe(
      '180.00° · One side',
    );
    expect(revolveAngleText({ ...base, angleMode: 'two-sides', angleDeg: 45 })).toBe(
      '45.00° / 90.00° · Two sides',
    );
  });

  it('names the axis and hides the label when no axis is picked', () => {
    expect(revolveAxisText(base)).toBe('Y axis');
    expect(revolveAxisText({ ...base, axis: { kind: 'line', entityId: 'l1' } })).toBe(
      'Sketch line',
    );
    expect(revolveAxisText({ ...base, axis: null })).toBeNull();
  });

  it('spans the base axis over the bodies with a margin and a minimum length', () => {
    expect(revolveAxisSegment(base, [])).toEqual({
      a: { x: 0, y: -20, z: 0 },
      b: { x: 0, y: 20, z: 0 },
    });
    const seg = revolveAxisSegment(base, [body([-30, -40, 0], [30, 10, 20])]);
    expect(seg?.a.y).toBeCloseTo(-50);
    expect(seg?.b.y).toBe(20);
    expect(revolveAxisSegment({ ...base, axis: { kind: 'line', entityId: 'l1' } }, [])).toBeNull();
  });

  it('anchors to the top centre of the bodies when there is no base axis', () => {
    expect(revolveFallbackAnchor([body([0, 0, 0], [10, 20, 5])])).toEqual({ x: 5, y: 10, z: 5 });
    expect(revolveFallbackAnchor([])).toEqual({ x: 0, y: 0, z: 0 });
  });
});
