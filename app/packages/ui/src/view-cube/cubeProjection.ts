import type { CameraState, Vec3 } from '@3da/core';
import type { ViewCubeFaceId } from './viewCubeLayout';

export type CubeAxis = 'x' | 'y' | 'z';

export type ProjectedCubeEdge = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly axis: CubeAxis;
};

export type CubePoint = { readonly x: number; readonly y: number };

/** Face quad in SVG space: a = UV (0,0), b = (1,0), d = (0,1), c = (1,1). */
export type CubeQuad = readonly [CubePoint, CubePoint, CubePoint, CubePoint];

export type ProjectedCubeFace = {
  readonly id: ViewCubeFaceId;
  readonly label: string;
  readonly title: string;
  readonly fill: string;
  readonly points: string;
  readonly hitPoints: string;
  readonly quad: CubeQuad;
  readonly edges: readonly ProjectedCubeEdge[];
  readonly labelTransform: string;
  readonly labelFontSize: number;
  readonly depth: number;
  readonly badgePos: { readonly x: number; readonly y: number };
};

export type CubeRotationBasis = {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly fromTarget: Vec3;
};

export const CUBE_SVG_SIZE = 128;
export const CUBE_SVG_CENTER = 64;
export const CUBE_SVG_SCALE = 36;
export const CUBE_FACE_VISIBLE_DOT = 0.02;
/** Edge chamfer as a fraction of the cube half extent (about 3.5% of an edge; guess). */
export const CUBE_FACE_CHAMFER = 0.07;

type FaceSpec = {
  readonly id: ViewCubeFaceId;
  readonly label: string;
  readonly title: string;
  readonly fill: string;
  readonly normal: Vec3;
  readonly corners: readonly [Vec3, Vec3, Vec3, Vec3];
  readonly edgeAxes: readonly [CubeAxis, CubeAxis, CubeAxis, CubeAxis];
  readonly labelFontSize: number;
};

const CUBE_FACES: readonly FaceSpec[] = [
  {
    id: 'front',
    label: 'FRONT',
    title: 'Front view (Shift+click for Back)',
    fill: '#30363b',
    normal: { x: 0, y: -1, z: 0 },
    corners: [
      { x: -1, y: -1, z: -1 },
      { x: 1, y: -1, z: -1 },
      { x: 1, y: -1, z: 1 },
      { x: -1, y: -1, z: 1 },
    ],
    edgeAxes: ['x', 'z', 'x', 'z'],
    labelFontSize: 13,
  },
  {
    id: 'back',
    label: 'BACK',
    title: 'Back view (Shift+click for Front)',
    fill: '#2d3338',
    normal: { x: 0, y: 1, z: 0 },
    corners: [
      { x: 1, y: 1, z: -1 },
      { x: -1, y: 1, z: -1 },
      { x: -1, y: 1, z: 1 },
      { x: 1, y: 1, z: 1 },
    ],
    edgeAxes: ['x', 'z', 'x', 'z'],
    labelFontSize: 13,
  },
  {
    id: 'right',
    label: 'RIGHT',
    title: 'Right view (Shift+click for Left)',
    fill: '#2a2f34',
    normal: { x: 1, y: 0, z: 0 },
    corners: [
      { x: 1, y: -1, z: -1 },
      { x: 1, y: 1, z: -1 },
      { x: 1, y: 1, z: 1 },
      { x: 1, y: -1, z: 1 },
    ],
    edgeAxes: ['y', 'z', 'y', 'z'],
    labelFontSize: 13,
  },
  {
    id: 'left',
    label: 'LEFT',
    title: 'Left view (Shift+click for Right)',
    fill: '#262b30',
    normal: { x: -1, y: 0, z: 0 },
    corners: [
      { x: -1, y: 1, z: -1 },
      { x: -1, y: -1, z: -1 },
      { x: -1, y: -1, z: 1 },
      { x: -1, y: 1, z: 1 },
    ],
    edgeAxes: ['y', 'z', 'y', 'z'],
    labelFontSize: 13,
  },
  {
    id: 'top',
    label: 'TOP',
    title: 'Top view (Shift+click for Bottom)',
    fill: '#3a4046',
    normal: { x: 0, y: 0, z: 1 },
    corners: [
      { x: -1, y: -1, z: 1 },
      { x: 1, y: -1, z: 1 },
      { x: 1, y: 1, z: 1 },
      { x: -1, y: 1, z: 1 },
    ],
    edgeAxes: ['x', 'y', 'x', 'y'],
    labelFontSize: 13,
  },
  {
    id: 'bottom',
    label: 'BOTTOM',
    title: 'Bottom view (Shift+click for Top)',
    fill: '#22262b',
    normal: { x: 0, y: 0, z: -1 },
    corners: [
      { x: -1, y: 1, z: -1 },
      { x: 1, y: 1, z: -1 },
      { x: 1, y: -1, z: -1 },
      { x: -1, y: -1, z: -1 },
    ],
    edgeAxes: ['x', 'y', 'x', 'y'],
    labelFontSize: 13,
  },
];

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalizeVec(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) {
    return fallback;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Orthonormal camera basis matching Three.js lookAt (right, up, fromTarget). */
export function cameraRotationBasis(camera: CameraState): CubeRotationBasis {
  const fromTarget = normalizeVec(
    {
      x: camera.position.x - camera.target.x,
      y: camera.position.y - camera.target.y,
      z: camera.position.z - camera.target.z,
    },
    { x: 0, y: 0, z: 1 },
  );
  const look = { x: -fromTarget.x, y: -fromTarget.y, z: -fromTarget.z };
  let rawRight = cross(look, camera.up);
  if (Math.hypot(rawRight.x, rawRight.y, rawRight.z) < 1e-6) {
    const fallbackUp = Math.abs(look.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
    rawRight = cross(look, fallbackUp);
  }
  const right = normalizeVec(rawRight, { x: 1, y: 0, z: 0 });
  const up = normalizeVec(cross(right, look), { x: 0, y: 1, z: 0 });
  return { right, up, fromTarget };
}

function canonicalQuaternion(
  x: number,
  y: number,
  z: number,
  w: number,
): readonly [number, number, number, number] {
  const len = Math.hypot(x, y, z, w) || 1;
  const q: [number, number, number, number] = [x / len, y / len, z / len, w / len];
  for (const idx of [3, 0, 1, 2] as const) {
    const val = q[idx];
    if (Math.abs(val) > 1e-6) {
      return val < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q;
    }
  }
  return q;
}

/** Canonical unit quaternion `[x, y, z, w]` of the camera's view orientation. */
export function cameraRotationQuaternion(
  camera: CameraState,
): readonly [number, number, number, number] {
  const { right: r, up: u, fromTarget: f } = cameraRotationBasis(camera);
  const trace = r.x + u.y + f.z;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return canonicalQuaternion((u.z - f.y) * s, (f.x - r.z) * s, (r.y - u.x) * s, 0.25 / s);
  }
  if (r.x > u.y && r.x > f.z) {
    const s = 2 * Math.sqrt(Math.max(1e-12, 1 + r.x - u.y - f.z));
    return canonicalQuaternion(0.25 * s, (u.x + r.y) / s, (f.x + r.z) / s, (u.z - f.y) / s);
  }
  if (u.y > f.z) {
    const s = 2 * Math.sqrt(Math.max(1e-12, 1 + u.y - r.x - f.z));
    return canonicalQuaternion((u.x + r.y) / s, 0.25 * s, (f.y + u.z) / s, (f.x - r.z) / s);
  }
  const s = 2 * Math.sqrt(Math.max(1e-12, 1 + f.z - r.x - u.y));
  return canonicalQuaternion((f.x + r.z) / s, (f.y + u.z) / s, 0.25 * s, (r.y - u.x) / s);
}

/** Quantized orientation key (invariant under pan, zoom, and camera distance). */
export function cameraRotationKey(camera: CameraState): string {
  const [x, y, z, w] = cameraRotationQuaternion(camera);
  const q = (v: number): number => Math.round(v * 10_000) || 0;
  return `${String(q(x))},${String(q(y))},${String(q(z))},${String(q(w))}`;
}

function projectCorner(
  corner: Vec3,
  basis: CubeRotationBasis,
): { readonly x: number; readonly y: number } {
  return {
    x: CUBE_SVG_CENTER + dot(corner, basis.right) * CUBE_SVG_SCALE,
    y: CUBE_SVG_CENTER - dot(corner, basis.up) * CUBE_SVG_SCALE,
  };
}

/** Face corner pulled in along the face plane by the edge chamfer (see cubeChamfer.ts). */
function insetCorner(corner: Vec3, normal: Vec3): Vec3 {
  const k = 1 - CUBE_FACE_CHAMFER;
  return {
    x: normal.x === 0 ? corner.x * k : corner.x,
    y: normal.y === 0 ? corner.y * k : corner.y,
    z: normal.z === 0 ? corner.z * k : corner.z,
  };
}

function projectFace(spec: FaceSpec, basis: CubeRotationBasis, depth: number): ProjectedCubeFace {
  const inset = spec.corners.map((p) => projectCorner(insetCorner(p, spec.normal), basis));
  const [a, b, c, d] = [
    projectCorner(spec.corners[0], basis),
    projectCorner(spec.corners[1], basis),
    projectCorner(spec.corners[2], basis),
    projectCorner(spec.corners[3], basis),
  ];
  const fmt = (list: readonly CubePoint[]): string =>
    list.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const points = fmt(inset);
  const quad: CubeQuad = [a, b, c, d];
  const edges: ProjectedCubeEdge[] = spec.edgeAxes.map((axis, i) => {
    const p1 = inset[i] ?? a;
    const p2 = inset[(i + 1) % 4] ?? a;
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, axis };
  });
  const ux = (b.x - a.x) / 2;
  const uy = (b.y - a.y) / 2;
  const vx = (d.x - a.x) / 2;
  const vy = (d.y - a.y) / 2;
  const mx = (a.x + c.x) / 2;
  const my = (a.y + c.y) / 2;
  const k = 1 / CUBE_SVG_SCALE;
  const f = (n: number): string => n.toFixed(4);
  const labelTransform = `matrix(${f(ux * k)} ${f(uy * k)} ${f(-vx * k)} ${f(-vy * k)} ${mx.toFixed(2)} ${my.toFixed(2)})`;
  return {
    id: spec.id,
    label: spec.label,
    title: spec.title,
    fill: spec.fill,
    points,
    hitPoints: fmt(quad),
    quad,
    edges,
    labelTransform,
    labelFontSize: spec.labelFontSize,
    depth,
    badgePos: { x: c.x, y: c.y },
  };
}

/** Projects visible cube faces in back-to-front painter's order matching the camera orientation. */
export function projectCubeFaces(camera: CameraState): readonly ProjectedCubeFace[] {
  const basis = cameraRotationBasis(camera);
  const visible: ProjectedCubeFace[] = [];
  for (const spec of CUBE_FACES) {
    const depth = dot(spec.normal, basis.fromTarget);
    if (depth > CUBE_FACE_VISIBLE_DOT) {
      visible.push(projectFace(spec, basis, depth));
    }
  }
  visible.sort((lhs, rhs) => lhs.depth - rhs.depth);
  return visible;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * UV of a point on a face quad. Origin is the face's bottom-left (corner a),
 * u runs toward b, v toward d. Points far outside the quad fall back to the centre.
 */
export function faceUvAt(
  quad: CubeQuad,
  point: CubePoint,
): { readonly u: number; readonly v: number } {
  const [a, b, , d] = quad;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const adx = d.x - a.x;
  const ady = d.y - a.y;
  const apx = point.x - a.x;
  const apy = point.y - a.y;
  const det = abx * ady - aby * adx;
  if (Math.abs(det) < 1e-6) return { u: 0.5, v: 0.5 };
  const u = (apx * ady - apy * adx) / det;
  const v = (abx * apy - aby * apx) / det;
  if (u < -0.2 || u > 1.2 || v < -0.2 || v > 1.2) return { u: 0.5, v: 0.5 };
  return { u: clamp01(u), v: clamp01(v) };
}
