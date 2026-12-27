import type { ScanTransform, Vec3 } from '@3da/core';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

export const IDENTITY_SCAN_TRANSFORM: ScanTransform = {
  positionMm: { x: 0, y: 0, z: 0 },
  rotationDeg: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function toV3(v: Vec3): Vector3 {
  return new Vector3(v.x, v.y, v.z);
}

export function fromV3(v: Vector3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function cleanZero(n: number): number {
  return Math.abs(n) < 1e-7 ? 0 : n;
}

/** Composes a 4x4 world matrix matching `retainedPoints.ts` (Euler XYZ degrees, pos mm, scale). */
export function composeScanTransformMatrix(transform?: ScanTransform): Matrix4 {
  const t = transform ?? IDENTITY_SCAN_TRANSFORM;
  const euler = new Euler(
    t.rotationDeg.x * DEG_TO_RAD,
    t.rotationDeg.y * DEG_TO_RAD,
    t.rotationDeg.z * DEG_TO_RAD,
    'XYZ',
  );
  const quat = new Quaternion().setFromEuler(euler);
  return new Matrix4().compose(
    new Vector3(t.positionMm.x, t.positionMm.y, t.positionMm.z),
    quat,
    new Vector3(t.scale.x, t.scale.y, t.scale.z),
  );
}

/** Decomposes a rigid/affine 4x4 matrix back into a `ScanTransform`, optionally preserving scale. */
export function decomposeRigidTransformMatrix(
  matrix: Matrix4,
  preserveScale?: Vec3,
): ScanTransform {
  const pos = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  matrix.decompose(pos, quat, scale);
  const euler = new Euler().setFromQuaternion(quat, 'XYZ');
  return {
    positionMm: { x: cleanZero(pos.x), y: cleanZero(pos.y), z: cleanZero(pos.z) },
    rotationDeg: {
      x: cleanZero(euler.x * RAD_TO_DEG),
      y: cleanZero(euler.y * RAD_TO_DEG),
      z: cleanZero(euler.z * RAD_TO_DEG),
    },
    scale: preserveScale
      ? { x: preserveScale.x, y: preserveScale.y, z: preserveScale.z }
      : { x: cleanZero(scale.x), y: cleanZero(scale.y), z: cleanZero(scale.z) },
  };
}

/** Transforms a local scan-space point into world coordinates (mm). */
export function transformPointByScan(pt: Vec3, transform?: ScanTransform): Vec3 {
  if (!transform) return pt;
  const v = new Vector3(pt.x, pt.y, pt.z).applyMatrix4(composeScanTransformMatrix(transform));
  return { x: v.x, y: v.y, z: v.z };
}

/** Transforms a world-space point (mm) into local scan coordinates. */
export function inverseTransformPointByScan(pt: Vec3, transform?: ScanTransform): Vec3 {
  if (!transform) return pt;
  const inv = composeScanTransformMatrix(transform).invert();
  const v = new Vector3(pt.x, pt.y, pt.z).applyMatrix4(inv);
  return { x: v.x, y: v.y, z: v.z };
}

/** Transforms a flat XYZ Float32Array by a scan transform (returns a fresh buffer if transform set). */
export function transformPositionsByScan(
  positions: Float32Array,
  transform?: ScanTransform,
): Float32Array {
  if (!transform) return positions;
  const mat = composeScanTransformMatrix(transform);
  const out = new Float32Array(positions.length);
  const tmp = new Vector3();
  for (let i = 0; i + 2 < positions.length; i += 3) {
    tmp.set(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0).applyMatrix4(mat);
    out[i] = tmp.x;
    out[i + 1] = tmp.y;
    out[i + 2] = tmp.z;
  }
  return out;
}

function getMatCell(m: number[][], r: number, c: number): number {
  return m[r]?.[c] ?? 0;
}

function setMatCell(m: number[][], r: number, c: number, val: number): void {
  const row = m[r];
  if (row) row[c] = val;
}

function findLargestOffDiag(a: number[][]): { p: number; q: number; maxOff: number } {
  let p = 0;
  let q = 1;
  let maxOff = Math.abs(getMatCell(a, 0, 1));
  const v02 = Math.abs(getMatCell(a, 0, 2));
  if (v02 > maxOff) {
    maxOff = v02;
    p = 0;
    q = 2;
  }
  const v12 = Math.abs(getMatCell(a, 1, 2));
  if (v12 > maxOff) {
    maxOff = v12;
    p = 1;
    q = 2;
  }
  return { p, q, maxOff };
}

function applyJacobiRotation(a: number[][], v: number[][], p: number, q: number): void {
  const app = getMatCell(a, p, p);
  const aqq = getMatCell(a, q, q);
  const apq = getMatCell(a, p, q);
  const theta = 0.5 * Math.atan2(2 * apq, aqq - app);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  for (let k = 0; k < 3; k += 1) {
    if (k !== p && k !== q) {
      const akp = getMatCell(a, k, p);
      const akq = getMatCell(a, k, q);
      setMatCell(a, k, p, c * akp - s * akq);
      setMatCell(a, p, k, c * akp - s * akq);
      setMatCell(a, k, q, s * akp + c * akq);
      setMatCell(a, q, k, s * akp + c * akq);
    }
  }
  setMatCell(a, p, p, c * c * app - 2 * s * c * apq + s * s * aqq);
  setMatCell(a, q, q, s * s * app + 2 * s * c * apq + c * c * aqq);
  setMatCell(a, p, q, 0);
  setMatCell(a, q, p, 0);
  for (let k = 0; k < 3; k += 1) {
    const vkp = getMatCell(v, k, p);
    const vkq = getMatCell(v, k, q);
    setMatCell(v, k, p, c * vkp - s * vkq);
    setMatCell(v, k, q, s * vkp + c * vkq);
  }
}

/** Computes eigenvalues and orthonormal eigenvectors of a 3x3 symmetric matrix via Jacobi sweeps. */
export function symmetricEigen3x3(cov: readonly number[]): {
  readonly values: [number, number, number];
  readonly vectors: [Vector3, Vector3, Vector3];
} {
  const a = [
    [cov[0] ?? 0, cov[1] ?? 0, cov[2] ?? 0],
    [cov[1] ?? 0, cov[3] ?? 0, cov[4] ?? 0],
    [cov[2] ?? 0, cov[4] ?? 0, cov[5] ?? 0],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let iter = 0; iter < 32; iter += 1) {
    const { p, q, maxOff } = findLargestOffDiag(a);
    if (maxOff < 1e-12) break;
    applyJacobiRotation(a, v, p, q);
  }
  const items = [0, 1, 2]
    .map((idx) => ({
      val: getMatCell(a, idx, idx),
      vec: new Vector3(
        getMatCell(v, 0, idx),
        getMatCell(v, 1, idx),
        getMatCell(v, 2, idx),
      ).normalize(),
    }))
    .sort((x, y) => y.val - x.val);
  const v0 = items[0]?.vec ?? new Vector3(1, 0, 0);
  const v1 = items[1]?.vec ?? new Vector3(0, 1, 0);
  const v2 = new Vector3().crossVectors(v0, v1).normalize();
  return {
    values: [items[0]?.val ?? 0, items[1]?.val ?? 0, items[2]?.val ?? 0],
    vectors: [v0, v1, v2],
  };
}

export function buildCovarianceFromPoints(points: readonly Vec3[]): {
  readonly centroid: Vector3;
  readonly cov: [number, number, number, number, number, number];
} {
  const c = new Vector3();
  for (const p of points) c.add(toV3(p));
  c.divideScalar(points.length);
  let cxx = 0;
  let cxy = 0;
  let cxz = 0;
  let cyy = 0;
  let cyz = 0;
  let czz = 0;
  for (const p of points) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dz = p.z - c.z;
    cxx += dx * dx;
    cxy += dx * dy;
    cxz += dx * dz;
    cyy += dy * dy;
    cyz += dy * dz;
    czz += dz * dz;
  }
  const inv = 1 / points.length;
  return {
    centroid: c,
    cov: [cxx * inv, cxy * inv, cxz * inv, cyy * inv, cyz * inv, czz * inv],
  };
}

/** Fits a best-fit plane to 3 or more non-collinear 3D points via PCA eigendecomposition. */
export function fitPlaneFromPoints(points: readonly Vec3[]): {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly rmsMm: number;
} {
  if (points.length < 3) {
    throw new Error('Select at least 3 points to fit a datum plane.');
  }
  const { centroid, cov } = buildCovarianceFromPoints(points);
  const eig = symmetricEigen3x3(cov);
  if (eig.values[1] < 1e-8) {
    throw new Error('Selected plane points are collinear. Spread them across the surface.');
  }
  const normal = eig.vectors[2].clone().normalize();
  let sumSq = 0;
  for (const p of points) {
    const d = toV3(p).sub(centroid).dot(normal);
    sumSq += d * d;
  }
  return {
    origin: fromV3(centroid),
    normal: fromV3(normal),
    rmsMm: Math.sqrt(sumSq / points.length),
  };
}
