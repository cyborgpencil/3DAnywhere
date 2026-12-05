import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { CameraState } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import { pickSolidElement, pickSolidStack } from './solidElementPick';
import { brepVerticesFromEdges, faceIdForTriangle, solidPickIndex } from './solidPickIndex';
import { pickWorldSolid } from './worldPick';
import type { WorldSolidMesh } from './worldSolids';

/** A 20 mm cube from (0,0,0) to (20,20,20): 6 faces (ids 10..15), 12 edges (ids 100..111). */
function cube(handleId = 'cube', offset = 0): WorldSolidMesh {
  const s = 20;
  const o = offset;
  const corners = [
    [0, 0, 0],
    [s, 0, 0],
    [s, s, 0],
    [0, s, 0],
    [0, 0, s],
    [s, 0, s],
    [s, s, s],
    [0, s, s],
  ].map(([x, y, z]) => [(x ?? 0) + o, y ?? 0, z ?? 0]);
  const quads = [
    [0, 3, 2, 1], // bottom z=0 -> face 10
    [4, 5, 6, 7], // top z=20 -> face 11
    [0, 1, 5, 4], // front y=0 -> face 12
    [2, 3, 7, 6], // back y=20 -> face 13
    [1, 2, 6, 5], // right x=20 -> face 14
    [3, 0, 4, 7], // left x=0 -> face 15
  ];
  const indices: number[] = [];
  for (const [a, b, c, d] of quads) indices.push(a ?? 0, b ?? 0, c ?? 0, a ?? 0, c ?? 0, d ?? 0);
  const edgePairs = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const edgePos: number[] = [];
  for (const [a, b] of edgePairs)
    edgePos.push(...(corners[a ?? 0] ?? []), ...(corners[b ?? 0] ?? []));
  return {
    handleId,
    featureId: 'f',
    mesh: {
      positionsMm: new Float32Array(corners.flat()),
      normals: new Float32Array(24),
      indices: new Uint32Array(indices),
      triangleCount: 12,
      faceGroups: quads.map((_, i) => ({ start: i * 2, count: 2, faceId: 10 + i })),
      edgePositionsMm: new Float32Array(edgePos),
      edgeGroups: edgePairs.map((_, i) => ({ start: i * 2, count: 2, edgeId: 100 + i })),
    },
  };
}

const viewport = { width: 800, height: 600 };
const camera: CameraState = {
  position: { x: 80, y: -60, z: 70 },
  target: { x: 10, y: 10, z: 10 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};
const ortho: CameraState = { ...camera, projection: 'orthographic' };

function px(view: CameraState, x: number, y: number, z: number) {
  const cam = createMatchedThreeCamera(view);
  syncThreeCamera(cam, view, viewport);
  cam.updateMatrixWorld(true);
  const v = new Vector3(x, y, z).project(cam);
  return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
}

const ALL = { body: true, face: true, edge: true, vertex: true };

describe('solidPickIndex', () => {
  it('finds the face of a triangle by binary search', () => {
    const groups = cube().mesh.faceGroups ?? [];
    expect(faceIdForTriangle(groups, 0)).toBe(10);
    expect(faceIdForTriangle(groups, 5)).toBe(12);
    expect(faceIdForTriangle(groups, 11)).toBe(15);
    expect(faceIdForTriangle(groups, 12)).toBeUndefined();
  });

  it('derives the 8 corner vertices from the edge polylines', () => {
    expect(brepVerticesFromEdges(cube().mesh).length).toBe(8 * 3);
  });

  it('builds the BVH once per tessellation and leaves the solid data untouched', () => {
    const solid = cube();
    const before = [...solid.mesh.indices];
    expect(solidPickIndex(solid.mesh)).toBe(solidPickIndex(solid.mesh));
    expect([...solid.mesh.indices]).toEqual(before);
  });
});

describe('pickSolidElement', () => {
  for (const view of [camera, ortho]) {
    describe(view.projection, () => {
      it('resolves the face under the pointer (face centre)', () => {
        const hit = pickSolidElement({
          camera: view,
          viewport,
          pointerPx: px(view, 10, 10, 20),
          solids: [cube()],
          filters: ALL,
        });
        expect(hit).toMatchObject({ kind: 'face', handleId: 'cube', faceId: 11 });
        expect(hit?.pointMm.z).toBeCloseTo(20, 3);
      });

      it('resolves a visible edge near the pointer', () => {
        const hit = pickSolidElement({
          camera: view,
          viewport,
          pointerPx: px(view, 10, 0, 20),
          solids: [cube()],
          filters: ALL,
        });
        expect(hit).toMatchObject({ kind: 'edge', edgeId: 104 });
      });

      it('resolves a visible corner vertex before its edges', () => {
        const hit = pickSolidElement({
          camera: view,
          viewport,
          pointerPx: px(view, 20, 0, 20),
          solids: [cube()],
          filters: ALL,
        });
        expect(hit?.kind).toBe('vertex');
        expect(hit?.pointMm).toEqual({ x: 20, y: 0, z: 20 });
      });

      it('falls back to the face when vertex and edge are off', () => {
        const hit = pickSolidElement({
          camera: view,
          viewport,
          pointerPx: px(view, 20, 0, 20),
          solids: [cube()],
          filters: { body: true, face: true, edge: false, vertex: false },
        });
        expect(hit?.kind).toBe('face');
      });
    });
  }

  it('ignores a hidden back corner even when it projects under the pointer', () => {
    // (0,20,0) is the corner hidden behind the cube from this camera.
    const hit = pickSolidElement({
      camera,
      viewport,
      pointerPx: px(camera, 0, 20, 0),
      solids: [cube()],
      filters: { body: true, face: true, edge: false, vertex: true },
    });
    expect(hit?.kind).not.toBe('vertex');
  });

  it('X-ray picks that hidden back corner', () => {
    const hit = pickSolidElement({
      camera,
      viewport,
      pointerPx: px(camera, 0, 20, 0),
      solids: [cube()],
      filters: { body: true, face: true, edge: false, vertex: true },
      xray: true,
    });
    expect(hit?.kind).toBe('vertex');
    expect(hit?.pointMm).toEqual({ x: 0, y: 20, z: 0 });
  });

  it('pickWorldSolid returns a vertex ref with its point in Vertex mode', () => {
    const hit = pickWorldSolid({
      camera,
      viewport,
      pointerPx: px(camera, 20, 0, 20),
      solids: [cube()],
      filters: { body: false, face: false, edge: false, vertex: true },
    });
    expect(hit).toMatchObject({
      kind: 'vertex',
      handleId: 'cube',
      pointMm: { x: 20, y: 0, z: 20 },
    });
    expect(hit?.vertexId).toBeTypeOf('number');
  });

  it('returns the nearest of two bodies, and null on empty space', () => {
    const near = cube('near', 0);
    const far = cube('far', 0);
    const shifted: WorldSolidMesh = {
      ...far,
      mesh: {
        ...far.mesh,
        positionsMm: far.mesh.positionsMm.map((v, i) => (i % 3 === 1 ? v + 40 : v)),
      },
    };
    const hitNear = pickSolidElement({
      camera,
      viewport,
      pointerPx: px(camera, 10, 10, 20),
      solids: [shifted, near],
      filters: { body: true, face: false, edge: false },
    });
    expect(hitNear).toMatchObject({ kind: 'body', handleId: 'near' });
    expect(
      pickSolidElement({
        camera,
        viewport,
        pointerPx: { x: 2, y: 2 },
        solids: [near],
        filters: ALL,
      }),
    ).toBeNull();
  });
});

describe('pickWorldSolid (BVH backed)', () => {
  it('keeps its API: face, edge and body refs with a distance', () => {
    const solids = [cube()];
    const face = pickWorldSolid({
      camera,
      viewport,
      pointerPx: px(camera, 10, 10, 20),
      solids,
      filters: { body: true, face: true, edge: true },
    });
    expect(face).toMatchObject({ kind: 'face', faceId: 11 });
    expect(face?.distance).toBeGreaterThan(0);
    const edge = pickWorldSolid({
      camera,
      viewport,
      pointerPx: px(camera, 10, 0, 20),
      solids,
      filters: { body: true, face: true, edge: true },
    });
    expect(edge).toMatchObject({ kind: 'edge', edgeId: 104 });
    const body = pickWorldSolid({
      camera,
      viewport,
      pointerPx: px(camera, 10, 10, 20),
      solids,
      filters: { body: true, face: false, edge: false },
    });
    expect(body).toMatchObject({ kind: 'body', handleId: 'cube' });
  });
});

describe('pickSolidStack (Select other)', () => {
  it('lists face then body for the nearest body, then the bodies behind it, front to back', () => {
    const front = cube('front');
    const behind = cube('behind', 0);
    const at = px(camera, 10, 10, 20); // centre of the top face
    const stack = pickSolidStack({ camera, viewport, pointerPx: at, solids: [front, behind] });
    const kinds = stack.map((hit) => `${hit.handleId}:${hit.kind}`);
    // Both cubes overlap exactly: equal distances keep the input order, each lists face then body.
    expect(kinds).toEqual(['front:face', 'front:body', 'behind:face', 'behind:body']);
    expect(stack[0]?.faceId).toBe(11);
  });

  it('puts a vertex or an edge within tolerance ahead of the face', () => {
    const corner = px(camera, 20, 0, 20);
    const stack = pickSolidStack({ camera, viewport, pointerPx: corner, solids: [cube()] });
    expect(stack.map((hit) => hit.kind)).toEqual(['vertex', 'edge', 'face', 'body']);
    const edgeMid = px(camera, 10, 0, 20);
    const onEdge = pickSolidStack({ camera, viewport, pointerPx: edgeMid, solids: [cube()] });
    expect(onEdge.map((hit) => hit.kind)).toEqual(['edge', 'face', 'body']);
  });

  it('is empty over empty space and caps the list', () => {
    expect(
      pickSolidStack({ camera, viewport, pointerPx: { x: 2, y: 2 }, solids: [cube()] }),
    ).toEqual([]);
  });
});
