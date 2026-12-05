import { describe, expect, it, vi } from 'vitest';
import type { CameraState } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { pickBodyFeatureIdAt } from './pickFaceAdapter';

const CAMERA: CameraState = {
  position: { x: 100, y: -100, z: 100 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};
const VIEWPORT = { width: 800, height: 600 };

function makeSolid(handleId: string, featureId: string | null): WorldSolidMesh {
  return {
    handleId,
    featureId,
    mesh: {
      positionsMm: new Float32Array(9),
      normals: new Float32Array(9),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

describe('pickBodyFeatureIdAt (body double-click mapping)', () => {
  it('picks in body-only mode and returns the matching solid featureId', () => {
    const pickWorldSolid = vi.fn(() => ({
      kind: 'body' as const,
      handleId: 'h-cut',
      distance: 42,
    }));
    const solids = [makeSolid('h-ex', 'ex-1'), makeSolid('h-cut', 'cut-1')];
    const featureId = pickBodyFeatureIdAt(
      { pickWorldSolid },
      { camera: CAMERA, viewport: VIEWPORT, point: { x: 120, y: 80 }, solids },
    );
    expect(featureId).toBe('cut-1');
    expect(pickWorldSolid).toHaveBeenCalledWith({
      camera: CAMERA,
      viewport: VIEWPORT,
      pointerPx: { x: 120, y: 80 },
      solids,
      filters: { body: true, face: false, edge: false },
    });
  });

  it('returns null on empty space or when the hit solid has no featureId', () => {
    const miss = pickBodyFeatureIdAt(
      { pickWorldSolid: () => null },
      {
        camera: CAMERA,
        viewport: VIEWPORT,
        point: { x: 10, y: 10 },
        solids: [makeSolid('h-ex', 'ex-1')],
      },
    );
    expect(miss).toBeNull();

    const importedHit = pickBodyFeatureIdAt(
      {
        pickWorldSolid: () => ({ kind: 'body', handleId: 'h-import', distance: 10 }),
      },
      {
        camera: CAMERA,
        viewport: VIEWPORT,
        point: { x: 10, y: 10 },
        solids: [makeSolid('h-import', null)],
      },
    );
    expect(importedHit).toBeNull();
  });
});
