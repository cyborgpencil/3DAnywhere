import { describe, expect, it } from 'vitest';
import type { FilletDraft } from '../../../features/fillet/src/types';
import type { BodyMeshView } from '../model/rebuildController';
import { filletLabelText, pickedEdgeSegments } from './filletOverlayGeometry';

const draft: FilletDraft = {
  mode: 'fillet',
  edges: [],
  radiusMm: 6,
  chamferType: 'equal',
  distanceMm: 2,
  distance2Mm: 3,
  angleDeg: 45,
  tangentChain: true,
};

describe('filletLabelText', () => {
  it('shows R for Fillet and D for each Chamfer type', () => {
    expect(filletLabelText(draft, 'mm', 0.01)).toBe('R 6.00 mm');
    expect(filletLabelText({ ...draft, mode: 'chamfer' }, 'mm', 0.01)).toBe('D 2.00 mm');
    expect(
      filletLabelText({ ...draft, mode: 'chamfer', chamferType: 'two-distances' }, 'mm', 0.01),
    ).toBe('D 2.00 mm × 3.00 mm');
    expect(
      filletLabelText({ ...draft, mode: 'chamfer', chamferType: 'distance-angle' }, 'mm', 0.01),
    ).toBe('D 2.00 mm · 45°');
  });
});

describe('pickedEdgeSegments', () => {
  it('returns the segments of picked edges in pick order and skips others', () => {
    const refA = { featureId: 'f1', roleA: 'side:1', roleB: 'cap:end' };
    const refB = { featureId: 'f1', roleA: 'side:2', roleB: 'cap:end' };
    const refC = { featureId: 'f1', roleA: 'side:3', roleB: 'cap:end' };
    const mesh = {
      handleId: 'h1',
      featureId: 'f1',
      mesh: {
        edgePositionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2, 0, 5, 5, 5, 6, 6, 6]),
        edgeGroups: [
          { start: 0, count: 2, edgeId: 0, ref: refA },
          { start: 2, count: 2, edgeId: 1, ref: refC },
          { start: 4, count: 2, edgeId: 2, ref: refB },
        ],
      },
    } as unknown as BodyMeshView;
    const segs = pickedEdgeSegments([refB, refA], [mesh]);
    expect(segs).toHaveLength(2);
    expect(segs[0]).toEqual([{ a: { x: 5, y: 5, z: 5 }, b: { x: 6, y: 6, z: 6 } }]);
    expect(segs[1]).toEqual([{ a: { x: 0, y: 0, z: 0 }, b: { x: 1, y: 0, z: 0 } }]);
  });
});
