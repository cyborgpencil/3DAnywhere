import type { Vec3 } from '@3da/core';
import { Matrix3, Matrix4, Vector3 } from 'three';
import { symmetricEigen3x3, toV3 } from './scanAlignmentMath';

export function huberWeight(residual: number, delta: number): number {
  const abs = Math.abs(residual);
  if (abs <= delta || abs < 1e-12) return 1;
  return delta / abs;
}

export function computeCentroid(points: readonly Vec3[]): Vector3 {
  const c = new Vector3();
  if (points.length === 0) return c;
  for (const p of points) {
    c.x += p.x;
    c.y += p.y;
    c.z += p.z;
  }
  return c.divideScalar(points.length);
}

/** Checks whether a set of 3D points is collinear or coincident (rank < 2). */
export function arePointsCollinear(points: readonly Vec3[], eps = 1e-5): boolean {
  if (points.length < 3) return true;
  const c = computeCentroid(points);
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
  const eig = symmetricEigen3x3([cxx, cxy, cxz, cyy, cyz, czz]);
  const scale = Math.max(eig.values[0], 1e-12);
  return eig.values[1] < eps * eps * scale || eig.values[1] < 1e-8;
}

function mul3(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let k = 0; k < 3; k += 1) {
        sum += (a[r * 3 + k] ?? 0) * (b[k * 3 + c] ?? 0);
      }
      out[r * 3 + c] = sum;
    }
  }
  return out;
}

function transpose3(m: readonly number[]): number[] {
  return [
    m[0] ?? 0,
    m[3] ?? 0,
    m[6] ?? 0,
    m[1] ?? 0,
    m[4] ?? 0,
    m[7] ?? 0,
    m[2] ?? 0,
    m[5] ?? 0,
    m[8] ?? 0,
  ];
}

function det3(m: readonly number[]): number {
  const a = m[0] ?? 0;
  const b = m[1] ?? 0;
  const c = m[2] ?? 0;
  const d = m[3] ?? 0;
  const e = m[4] ?? 0;
  const f = m[5] ?? 0;
  const g = m[6] ?? 0;
  const h = m[7] ?? 0;
  const i = m[8] ?? 0;
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

function colVec(m: readonly number[], col: number): Vector3 {
  return new Vector3(m[col] ?? 0, m[3 + col] ?? 0, m[6 + col] ?? 0);
}

function makeOrthonormalU(
  h: readonly number[],
  v: readonly number[],
  s: readonly number[],
): number[] {
  const cols: Vector3[] = [];
  for (let k = 0; k < 3; k += 1) {
    const sv = s[k] ?? 0;
    if (sv > 1e-8) {
      const vk = colVec(v, k);
      const uk = new Vector3(
        ((h[0] ?? 0) * vk.x + (h[1] ?? 0) * vk.y + (h[2] ?? 0) * vk.z) / sv,
        ((h[3] ?? 0) * vk.x + (h[4] ?? 0) * vk.y + (h[5] ?? 0) * vk.z) / sv,
        ((h[6] ?? 0) * vk.x + (h[7] ?? 0) * vk.y + (h[8] ?? 0) * vk.z) / sv,
      );
      cols.push(uk.normalize());
    } else {
      cols.push(new Vector3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0));
    }
  }
  const u0 = (cols[0] ?? new Vector3(1, 0, 0)).clone().normalize();
  const u1Raw = (cols[1] ?? new Vector3(0, 1, 0))
    .clone()
    .addScaledVector(u0, -u0.dot(cols[1] ?? new Vector3(0, 1, 0)));
  let u1 = u1Raw;
  if (u1.lengthSq() < 1e-8) {
    u1 = Math.abs(u0.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    u1.addScaledVector(u0, -u0.dot(u1));
  }
  u1.normalize();
  const u2 = new Vector3().crossVectors(u0, u1).normalize();
  return [u0.x, u1.x, u2.x, u0.y, u1.y, u2.y, u0.z, u1.z, u2.z];
}

function buildCrossCov(
  src: readonly Vec3[],
  dst: readonly Vec3[],
  cs: Vector3,
  cd: Vector3,
  weights?: readonly number[],
): number[] {
  const h = new Array<number>(9).fill(0);
  for (let i = 0; i < src.length; i += 1) {
    const sp = src[i];
    const dp = dst[i];
    if (!sp || !dp) continue;
    const w = weights?.[i] ?? 1;
    const px = sp.x - cs.x;
    const py = sp.y - cs.y;
    const pz = sp.z - cs.z;
    const qx = dp.x - cd.x;
    const qy = dp.y - cd.y;
    const qz = dp.z - cd.z;
    h[0] = (h[0] ?? 0) + w * px * qx;
    h[1] = (h[1] ?? 0) + w * px * qy;
    h[2] = (h[2] ?? 0) + w * px * qz;
    h[3] = (h[3] ?? 0) + w * py * qx;
    h[4] = (h[4] ?? 0) + w * py * qy;
    h[5] = (h[5] ?? 0) + w * py * qz;
    h[6] = (h[6] ?? 0) + w * pz * qx;
    h[7] = (h[7] ?? 0) + w * pz * qy;
    h[8] = (h[8] ?? 0) + w * pz * qz;
  }
  return h;
}

/**
 * Computes optimal proper rigid transform R (det=+1, no scaling), t minimizing
 * sum_i w_i || R * src_i + t - dst_i ||^2 via Kabsch SVD on H = sum w_i (src - cs)(dst - cd)^T.
 */
export function solveWeightedKabsch(
  src: readonly Vec3[],
  dst: readonly Vec3[],
  weights?: readonly number[],
): { readonly rotation: Matrix3; readonly translation: Vector3 } {
  let wSum = 0;
  const cs = new Vector3();
  const cd = new Vector3();
  for (let i = 0; i < src.length; i += 1) {
    const sp = src[i];
    const dp = dst[i];
    if (!sp || !dp) continue;
    const w = weights?.[i] ?? 1;
    wSum += w;
    cs.addScaledVector(toV3(sp), w);
    cd.addScaledVector(toV3(dp), w);
  }
  if (wSum < 1e-12) return { rotation: new Matrix3(), translation: new Vector3() };
  cs.divideScalar(wSum);
  cd.divideScalar(wSum);
  const h = buildCrossCov(src, dst, cs, cd, weights);
  const htH = mul3(transpose3(h), h);
  const eig = symmetricEigen3x3([
    htH[0] ?? 0,
    htH[1] ?? 0,
    htH[2] ?? 0,
    htH[4] ?? 0,
    htH[5] ?? 0,
    htH[8] ?? 0,
  ]);
  const vMat = [
    eig.vectors[0].x,
    eig.vectors[1].x,
    eig.vectors[2].x,
    eig.vectors[0].y,
    eig.vectors[1].y,
    eig.vectors[2].y,
    eig.vectors[0].z,
    eig.vectors[1].z,
    eig.vectors[2].z,
  ];
  const sVals = eig.values.map((val) => Math.sqrt(Math.max(0, val)));
  const uMat = makeOrthonormalU(h, vMat, sVals);
  let rArr = mul3(vMat, transpose3(uMat));
  if (det3(rArr) < 0) {
    const vFix = [...vMat];
    vFix[2] = -(vFix[2] ?? 0);
    vFix[5] = -(vFix[5] ?? 0);
    vFix[8] = -(vFix[8] ?? 0);
    rArr = mul3(vFix, transpose3(uMat));
  }
  const rotation = new Matrix3().set(
    rArr[0] ?? 1,
    rArr[1] ?? 0,
    rArr[2] ?? 0,
    rArr[3] ?? 0,
    rArr[4] ?? 1,
    rArr[5] ?? 0,
    rArr[6] ?? 0,
    rArr[7] ?? 0,
    rArr[8] ?? 1,
  );
  return { rotation, translation: cd.clone().sub(cs.clone().applyMatrix3(rotation)) };
}

export function rigidToMatrix4(rot: Matrix3, trans: Vector3): Matrix4 {
  const e = rot.elements;
  return new Matrix4().set(
    e[0],
    e[3],
    e[6],
    trans.x,
    e[1],
    e[4],
    e[7],
    trans.y,
    e[2],
    e[5],
    e[8],
    trans.z,
    0,
    0,
    0,
    1,
  );
}

/** Solves an n x n dense linear system A x = b via Gaussian elimination with partial pivoting. */
export function solveLinearSystem(
  aIn: readonly (readonly number[])[],
  bIn: readonly number[],
): number[] | null {
  const n = bIn.length;
  const a = aIn.map((row) => [...row]);
  const b = [...bIn];
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let best = Math.abs(a[col]?.[col] ?? 0);
    for (let r = col + 1; r < n; r += 1) {
      const mag = Math.abs(a[r]?.[col] ?? 0);
      if (mag > best) {
        best = mag;
        pivotRow = r;
      }
    }
    if (best < 1e-12) return null;
    if (pivotRow !== col) {
      const rowC = a[col];
      const rowP = a[pivotRow];
      if (rowC && rowP) {
        a[col] = rowP;
        a[pivotRow] = rowC;
      }
      const bc = b[col] ?? 0;
      b[col] = b[pivotRow] ?? 0;
      b[pivotRow] = bc;
    }
    const diag = a[col]?.[col] ?? 1;
    for (let r = col + 1; r < n; r += 1) {
      const f = (a[r]?.[col] ?? 0) / diag;
      const rr = a[r];
      const rc = a[col];
      if (!rr || !rc) continue;
      for (let c = col; c < n; c += 1) {
        rr[c] = (rr[c] ?? 0) - f * (rc[c] ?? 0);
      }
      b[r] = (b[r] ?? 0) - f * (b[col] ?? 0);
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = b[i] ?? 0;
    for (let c = i + 1; c < n; c += 1) {
      sum -= (a[i]?.[c] ?? 0) * (x[c] ?? 0);
    }
    x[i] = sum / (a[i]?.[i] ?? 1);
  }
  return x;
}

/**
 * Computes one small-angle linearized point-to-plane ICP step delta (rx, ry, rz, tx, ty, tz)
 * minimizing sum_i w_i ((p_i + w x p_i + t - q_i) . n_i)^2 with mild Tikhonov damping.
 */
export function solvePointToPlaneStep(
  correspondences: readonly {
    readonly p: Vec3;
    readonly q: Vec3;
    readonly n: Vec3;
    readonly w: number;
  }[],
): Matrix4 | null {
  const ata = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  const atb = new Array<number>(6).fill(0);
  for (const c of correspondences) {
    const px = c.p.x;
    const py = c.p.y;
    const pz = c.p.z;
    const nx = c.n.x;
    const ny = c.n.y;
    const nz = c.n.z;
    const j = [py * nz - pz * ny, pz * nx - px * nz, px * ny - py * nx, nx, ny, nz];
    const r = (c.q.x - px) * nx + (c.q.y - py) * ny + (c.q.z - pz) * nz;
    for (let a = 0; a < 6; a += 1) {
      const ja = j[a] ?? 0;
      atb[a] = (atb[a] ?? 0) + c.w * ja * r;
      const row = ata[a];
      if (!row) continue;
      for (let b = 0; b < 6; b += 1) {
        row[b] = (row[b] ?? 0) + c.w * ja * (j[b] ?? 0);
      }
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const row = ata[i];
    if (row) row[i] = (row[i] ?? 0) + 1e-4;
  }
  const x = solveLinearSystem(ata, atb);
  if (!x) return null;
  const rx = x[0] ?? 0;
  const ry = x[1] ?? 0;
  const rz = x[2] ?? 0;
  const tx = x[3] ?? 0;
  const ty = x[4] ?? 0;
  const tz = x[5] ?? 0;
  const angle = Math.hypot(rx, ry, rz);
  const delta = new Matrix4();
  if (angle > 1e-9) {
    delta.makeRotationAxis(new Vector3(rx / angle, ry / angle, rz / angle), angle);
  }
  delta.setPosition(tx, ty, tz);
  return delta;
}
