import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import {
  circleSelectWorldSolids,
  lassoSelectWorldSolids,
  paintSelectWorldSolids,
} from './worldRegionPick';
import type { WorldSolidMesh } from './worldSolids';

const camera: CameraState = {
  position: { x: 0, y: 0, z: 200 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  projection: 'orthographic',
  zoom: 1,
};

function makePointSolid(handleId: string, x: number, y: number, z: number): WorldSolidMesh {
  return {
    handleId,
    featureId: handleId,
    mesh: {
      positionsMm: new Float32Array([x, y, z, x + 2, y, z, x, y + 2, z]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

describe('worldRegionPick (B3)', () => {
  const viewport = { width: 800, height: 600 };
  const solids = [makePointSolid('origin-box', 0, 0, 0), makePointSolid('far-box', 400, 400, 0)];
  const filters = { body: true, face: false, edge: false };

  it('selects projected solids inside circle, lasso, and paint stroke', () => {
    expect(
      circleSelectWorldSolids({
        camera,
        viewport,
        circle: { centerX: 400, centerY: 300, radiusPx: 60 },
        solids,
        filters,
      }),
    ).toEqual([{ kind: 'body', handleId: 'origin-box' }]);

    expect(
      lassoSelectWorldSolids({
        camera,
        viewport,
        polygon: [
          { x: 350, y: 250 },
          { x: 450, y: 250 },
          { x: 450, y: 350 },
          { x: 350, y: 350 },
        ],
        solids,
        filters,
      }),
    ).toEqual([{ kind: 'body', handleId: 'origin-box' }]);

    expect(
      paintSelectWorldSolids({
        camera,
        viewport,
        strokePoints: [{ x: 400, y: 300 }],
        radiusPx: 40,
        solids,
        filters,
      }),
    ).toEqual([{ kind: 'body', handleId: 'origin-box' }]);
  });
});
