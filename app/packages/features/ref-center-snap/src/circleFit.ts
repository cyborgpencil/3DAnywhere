import type { Vec3, Vec3Mm } from '@3da/core';
import type { QuadrantDirection } from './types';

export type FittedCircle = {
  readonly centerMm: Vec3Mm;
  readonly radiusMm: number;
  readonly normal: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
  readonly isClosed: boolean;
  readonly quadrants: readonly {
    readonly dir: QuadrantDirection;
    readonly label: string;
    readonly worldMm: Vec3Mm;
  }[];
};

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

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

function len(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function norm(a: Vec3): Vec3 | null {
  const l = len(a);
  return l > 1e-7 ? scale(a, 1 / l) : null;
}

function solve3x3(
  mat: readonly number[][],
  rhs: readonly number[],
): [number, number, number] | null {
  const a = mat.map((row, idx) => [...row, rhs[idx] ?? 0]);
  for (let col = 0; col < 3; col += 1) {
    let pivotRow = col;
    let maxVal = Math.abs(a[col]?.[col] ?? 0);
    for (let r = col + 1; r < 3; r += 1) {
      const val = Math.abs(a[r]?.[col] ?? 0);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-9) return null;
    if (pivotRow !== col) {
      const colRow = a[col];
      const pivTarget = a[pivotRow];
      if (!colRow || !pivTarget) return null;
      a[col] = pivTarget;
      a[pivotRow] = colRow;
    }
    const curRow = a[col];
    const piv = curRow?.[col] ?? 0;
    if (!curRow || Math.abs(piv) < 1e-12) return null;
    for (let c = col; c < 4; c += 1) curRow[c] = (curRow[c] ?? 0) / piv;
    for (let r = 0; r < 3; r += 1) {
      if (r === col) continue;
      const targetRow = a[r];
      if (!targetRow) continue;
      const factor = targetRow[col] ?? 0;
      for (let c = col; c < 4; c += 1) {
        targetRow[c] = (targetRow[c] ?? 0) - factor * (curRow[c] ?? 0);
      }
    }
  }
  return [a[0]?.[3] ?? 0, a[1]?.[3] ?? 0, a[2]?.[3] ?? 0];
}

function computeLocalBasis(pts: readonly Vec3Mm[], centroid: Vec3Mm) {
  let nSum: Vec3 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const ptP = pts[i];
    const ptQ = pts[i + 1];
    if (!ptP || !ptQ) continue;
    const p = sub(ptP, centroid);
    const q = sub(ptQ, centroid);
    nSum = add(nSum, cross(p, q));
  }
  const n = norm(nSum);
  if (!n) return null;
  let maxPlaneDist = 0;
  let maxSpan = 0;
  for (const p of pts) {
    const d = sub(p, centroid);
    maxPlaneDist = Math.max(maxPlaneDist, Math.abs(dot(d, n)));
    maxSpan = Math.max(maxSpan, len(d));
  }
  if (maxSpan < 0.25 || maxPlaneDist > Math.max(0.08, 0.015 * maxSpan)) return null;
  const upRef: Vec3 = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const u = norm(cross(upRef, n));
  const v = u ? norm(cross(n, u)) : null;
  return u && v ? { u, v, n } : null;
}

function kasaCircleFit(pts2d: readonly { readonly x: number; readonly y: number }[]) {
  let sx = 0,
    sy = 0,
    sxx = 0,
    syy = 0,
    sxy = 0,
    sxz = 0,
    syz = 0,
    sz = 0;
  const n = pts2d.length;
  for (const p of pts2d) {
    const z = p.x * p.x + p.y * p.y;
    sx += p.x;
    sy += p.y;
    sxx += p.x * p.x;
    syy += p.y * p.y;
    sxy += p.x * p.y;
    sxz += p.x * z;
    syz += p.y * z;
    sz += z;
  }
  const solved = solve3x3(
    [
      [sxx, sxy, sx],
      [sxy, syy, sy],
      [sx, sy, n],
    ],
    [sxz, syz, sz],
  );
  if (!solved) return null;
  const cx = solved[0] * 0.5;
  const cy = solved[1] * 0.5;
  const rSq = solved[2] + cx * cx + cy * cy;
  if (!Number.isFinite(rSq) || rSq <= 0) return null;
  const r = Math.sqrt(rSq);
  if (r < 0.25) return null;
  let maxErr = 0;
  const angles: number[] = [];
  for (const p of pts2d) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    maxErr = Math.max(maxErr, Math.abs(Math.hypot(dx, dy) - r));
    let ang = Math.atan2(dy, dx);
    if (ang < 0) ang += Math.PI * 2;
    angles.push(ang);
  }
  if (maxErr > Math.max(0.08, 0.03 * r)) return null;
  return { cx, cy, r, angles };
}

function largestAngularGap(angles: readonly number[]) {
  const sorted = [...angles].sort((a, b) => a - b);
  let maxGap = 0;
  let gapStart = 0;
  let gapEnd = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i] ?? 0;
    const next = sorted[i + 1];
    const first = sorted[0] ?? 0;
    const b = next !== undefined ? next : first + Math.PI * 2;
    const gap = b - a;
    if (gap > maxGap) {
      maxGap = gap;
      gapStart = a;
      gapEnd = b;
    }
  }
  return { sweep: Math.PI * 2 - maxGap, maxGap, gapStart, gapEnd };
}

function isAngleInsideArc(angle: number, gapStart: number, gapEnd: number): boolean {
  const tau = Math.PI * 2;
  const a = ((angle % tau) + tau) % tau;
  const eps = 0.035;
  if (gapEnd <= tau) return !(a > gapStart + eps && a < gapEnd - eps);
  return a <= gapStart + eps && a >= gapEnd - tau - eps;
}

/**
 * Fits a 3D circular or arc edge in its own local plane `(u, v, n)` and computes its center and
 * invisible local cross-section quadrant points (`Top`, `Right`, `Bottom`, `Left`).
 */
export function fitCircularEdgeInLocalPlane(
  rawPoints: readonly Vec3Mm[],
  closedHint = false,
): FittedCircle | null {
  if (rawPoints.length < 6) return null;
  let sum: Vec3 = { x: 0, y: 0, z: 0 };
  for (const p of rawPoints) sum = add(sum, p);
  const centroid = scale(sum, 1 / rawPoints.length);
  const basis = computeLocalBasis(rawPoints, centroid);
  if (!basis) return null;

  const pts2d = rawPoints.map((p) => {
    const d = sub(p, centroid);
    return { x: dot(d, basis.u), y: dot(d, basis.v) };
  });
  const fit = kasaCircleFit(pts2d);
  if (!fit) return null;

  const coverage = largestAngularGap(fit.angles);
  if (coverage.sweep < Math.PI / 3) return null;
  const isClosed = closedHint || coverage.sweep >= 1.95 * Math.PI;
  const centerMm = add(centroid, add(scale(basis.u, fit.cx), scale(basis.v, fit.cy)));

  const defs: readonly {
    readonly dir: QuadrantDirection;
    readonly title: string;
    readonly angle: number;
    readonly vec: Vec3;
  }[] = [
    { dir: 'top', title: 'Quadrant (Top)', angle: Math.PI / 2, vec: basis.v },
    { dir: 'right', title: 'Quadrant (Right)', angle: 0, vec: basis.u },
    {
      dir: 'bottom',
      title: 'Quadrant (Bottom)',
      angle: 1.5 * Math.PI,
      vec: scale(basis.v, -1),
    },
    { dir: 'left', title: 'Quadrant (Left)', angle: Math.PI, vec: scale(basis.u, -1) },
  ];
  const quadrants = defs
    .filter((d) => isClosed || isAngleInsideArc(d.angle, coverage.gapStart, coverage.gapEnd))
    .map((d) => ({
      dir: d.dir,
      label: d.title,
      worldMm: add(centerMm, scale(d.vec, fit.r)),
    }));
  return {
    centerMm,
    radiusMm: fit.r,
    normal: basis.n,
    u: basis.u,
    v: basis.v,
    isClosed,
    quadrants,
  };
}
