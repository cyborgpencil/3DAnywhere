import type { CameraState } from '@3da/core';
import { makeSphereMesh, type FixtureMesh } from '../perf/meshFixture';

export type VisualFixtureScene = {
  readonly id: string;
  readonly label: string;
  readonly stlName: string;
  readonly xray: boolean;
  readonly camera: CameraState;
  readonly createMesh: () => FixtureMesh;
};

/** Generates a 12-triangle axis-aligned box mesh resting on Z=0 with outward normals. */
export function makeBoxMesh(widthMm: number, depthMm: number, heightMm: number): FixtureMesh {
  const hx = widthMm / 2;
  const hy = depthMm / 2;
  const hz = heightMm;
  const rawPositions = [
    [-hx, -hy, 0],
    [hx, -hy, 0],
    [hx, hy, 0],
    [-hx, hy, 0],
    [-hx, -hy, hz],
    [hx, -hy, hz],
    [hx, hy, hz],
    [-hx, hy, hz],
  ] as const;
  const positionsMm = new Float32Array(rawPositions.flat());
  const normals = new Float32Array(positionsMm.length);
  rawPositions.forEach(([x, y, z], i) => {
    const nz = z > 0 ? 1 : -1;
    const len = Math.hypot(x, y, nz) || 1;
    normals.set([x / len, y / len, nz / len], i * 3);
  });
  const indices = new Uint32Array([
    0,
    2,
    1,
    0,
    3,
    2, // bottom -Z
    4,
    5,
    6,
    4,
    6,
    7, // top +Z
    0,
    1,
    5,
    0,
    5,
    4, // front -Y
    1,
    2,
    6,
    1,
    6,
    5, // right +X
    2,
    3,
    7,
    2,
    7,
    6, // back +Y
    3,
    0,
    4,
    3,
    4,
    7, // left -X
  ]);
  return { positionsMm, normals, indices, triangleCount: indices.length / 3 };
}

export const VISUAL_FIXTURE_SCENES: readonly VisualFixtureScene[] = [
  {
    id: 'fixture-box-iso',
    label: '40x30x20 box ISO orthographic',
    stlName: 'fixture-box-iso.stl',
    xray: false,
    camera: {
      position: { x: 95, y: -95, z: 75 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'orthographic',
      zoom: 1.8,
    },
    createMesh: () => makeBoxMesh(40, 30, 20),
  },
  {
    id: 'fixture-sphere-persp',
    label: '2k-triangle sphere perspective',
    stlName: 'fixture-sphere-persp.stl',
    xray: false,
    camera: {
      position: { x: 90, y: -110, z: 65 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 1.0,
    },
    createMesh: () => makeSphereMesh(2_000, 35),
  },
  {
    id: 'fixture-box-xray',
    label: '40x30x20 box X-ray orthographic',
    stlName: 'fixture-box-xray.stl',
    xray: true,
    camera: {
      position: { x: 85, y: -115, z: 55 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'orthographic',
      zoom: 1.8,
    },
    createMesh: () => makeBoxMesh(40, 30, 20),
  },
];
