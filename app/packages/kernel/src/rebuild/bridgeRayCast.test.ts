import { describe, expect, it } from 'vitest';
import { tessellateBox } from '../fake/geometry';
import type { BoundingBoxMm } from '../protocol/types';
import {
  BRIDGE_SURFACE_TOL_MM,
  castBridgeSupportRay,
  detectBridgeSegmentSelfIntersection,
  flipSupportDirection,
  intersectRayMesh,
  isPointInExpandedBox,
  isPointOnOrInsideMesh,
  supportDirectionVector,
  type RaycastMeshInput,
} from './bridgeRayCast';

function boxMesh(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): RaycastMeshInput {
  const bbox: BoundingBoxMm = {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
  const m = tessellateBox('box', bbox, 'preview');
  return { positions: m.positionsMm, indices: m.indices, normals: m.normals };
}

function mergeMeshes(meshes: readonly RaycastMeshInput[]): RaycastMeshInput {
  let vertOffset = 0;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const m of meshes) {
    for (let i = 0; i < m.positions.length; i += 1) {
      positions.push(m.positions[i] ?? 0);
      normals.push(m.normals?.[i] ?? 0);
    }
    for (let i = 0; i < m.indices.length; i += 1) {
      indices.push((m.indices[i] ?? 0) + vertOffset);
    }
    vertOffset += Math.floor(m.positions.length / 3);
  }
  return { positions, indices, normals };
}

describe('bridgeRayCast', () => {
  it('maps and flips support directions cleanly', () => {
    expect(supportDirectionVector('-z')).toEqual({ x: 0, y: 0, z: -1 });
    expect(supportDirectionVector('+x')).toEqual({ x: 1, y: 0, z: 0 });
    expect(flipSupportDirection('-z')).toBe('+z');
    expect(flipSupportDirection('+y')).toBe('-y');
  });

  it('hits a box face right on the triangle diagonal without missing or duplicating', () => {
    const floor = boxMesh(0, 0, 0, 100, 60, 20);
    const hits = intersectRayMesh({ x: 50, y: 30, z: 210 }, { x: 0, y: 0, z: -1 }, floor);
    expect(hits).toHaveLength(2);
    expect(hits[0]?.entering).toBe(true);
    expect(hits[0]?.t).toBeCloseTo(190, 4);
    expect(hits[1]?.entering).toBe(false);
    expect(hits[1]?.t).toBeCloseTo(210, 4);
  });

  it('casts a -Z support ray from an overhang underside to the floor below (190.0 mm)', () => {
    const cBracket = mergeMeshes([
      boxMesh(0, 0, 0, 120, 60, 20), // lower floor z=[0..20]
      boxMesh(0, 0, 20, 30, 60, 210), // left spine
      boxMesh(0, 0, 210, 120, 60, 230), // upper overhang z=[210..230]
    ]);
    const res = castBridgeSupportRay(
      { x: 90, y: 30, z: 210 },
      supportDirectionVector('-z'),
      cBracket,
      'ex-1',
    );
    expect(res.selfIntersection).toBeNull();
    expect(res.hit).toMatchObject({
      targetBodyId: 'ex-1',
      pointMm: { x: 90, y: 30, z: 20 },
    });
    expect(res.hit?.distanceMm).toBeCloseTo(190, 3);
  });

  it('reports miss when ray casts into open space (+Z above overhang)', () => {
    const floor = boxMesh(0, 0, 0, 100, 60, 20);
    const res = castBridgeSupportRay({ x: 50, y: 30, z: 20 }, { x: 0, y: 0, z: 1 }, floor, 'ex-1');
    expect(res.hit).toBeNull();
    expect(res.selfIntersection).toBeNull();
  });

  it('detects self-intersection when a Support ray starts on the top face through the ledge', () => {
    const cBracket = mergeMeshes([boxMesh(0, 0, 0, 120, 60, 20), boxMesh(0, 0, 210, 120, 60, 230)]);
    const res = castBridgeSupportRay(
      { x: 90, y: 30, z: 230 },
      { x: 0, y: 0, z: -1 },
      cBracket,
      'b1',
    );
    expect(res.selfIntersection).not.toBeNull();
    expect(res.selfIntersection?.lengthMm).toBeCloseTo(20, 3);
    expect(res.hit?.distanceMm).toBeCloseTo(210, 3);
  });

  it('returns null for open U-slot air span and detects 24.0 mm middle wall crossing', () => {
    const uSlot = mergeMeshes([boxMesh(0, 0, 0, 20, 40, 60), boxMesh(140, 0, 0, 160, 40, 60)]);
    expect(
      detectBridgeSegmentSelfIntersection(
        { x: 20, y: 20, z: 40 },
        { x: 140, y: 20, z: 40 },
        uSlot,
        'u-body',
      ),
    ).toBeNull();

    const threeWall = mergeMeshes([
      boxMesh(0, 0, 0, 20, 40, 60),
      boxMesh(68, 0, 0, 92, 40, 60), // 24 mm middle wall
      boxMesh(140, 0, 0, 160, 40, 60),
    ]);
    const hit = detectBridgeSegmentSelfIntersection(
      { x: 20, y: 20, z: 40 },
      { x: 140, y: 20, z: 40 },
      threeWall,
      'three-wall',
    );
    expect(hit).not.toBeNull();
    expect(hit?.lengthMm).toBeCloseTo(24, 3);
    expect(hit?.startMm.x).toBeCloseTo(68, 3);
    expect(hit?.endMm.x).toBeCloseTo(92, 3);
  });

  it('ignores surface-grazing horizontal bridge segments across top faces', () => {
    const leftBox = boxMesh(0, 0, 0, 25, 40, 40);
    const rightBox = boxMesh(55, 0, 0, 80, 40, 40);
    expect(
      detectBridgeSegmentSelfIntersection(
        { x: 12.5, y: 20, z: 40 },
        { x: 67.5, y: 20, z: 40 },
        leftBox,
        'left',
      ),
    ).toBeNull();
    expect(
      detectBridgeSegmentSelfIntersection(
        { x: 12.5, y: 20, z: 40 },
        { x: 67.5, y: 20, z: 40 },
        rightBox,
        'right',
      ),
    ).toBeNull();
  });

  it('detects points on faces, edges, inside solids, and within curved-chord tolerance while rejecting L-bracket air corners', () => {
    const lBracket = mergeMeshes([
      boxMesh(0, 0, 0, 60, 40, 5), // base leg
      boxMesh(55, 0, 5, 60, 40, 50), // upright leg
    ]);
    // Inside solid, planar face, shared edge, and within 0.15 mm chordal tolerance -> true
    expect(isPointOnOrInsideMesh({ x: 30, y: 20, z: 2.5 }, lBracket)).toBe(true);
    expect(isPointOnOrInsideMesh({ x: 55, y: 20, z: 25 }, lBracket)).toBe(true);
    expect(isPointOnOrInsideMesh({ x: 55, y: 0, z: 50 }, lBracket)).toBe(true);
    expect(isPointOnOrInsideMesh({ x: 54.9, y: 20, z: 25 }, lBracket, BRIDGE_SURFACE_TOL_MM)).toBe(
      true,
    );
    // Open-air corner inside L-bracket AABB [0..60, 0..40, 0..50] but outside both legs -> false
    expect(
      isPointInExpandedBox(
        { x: 15, y: 20, z: 30 },
        { min: { x: 0, y: 0, z: 0 }, max: { x: 60, y: 40, z: 50 } },
      ),
    ).toBe(true);
    expect(isPointOnOrInsideMesh({ x: 15, y: 20, z: 30 }, lBracket)).toBe(false);
    // Point 2 mm away -> false
    expect(isPointOnOrInsideMesh({ x: 53, y: 20, z: 25 }, lBracket)).toBe(false);
  });
});
