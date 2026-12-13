import type { Vec3, Vec3Mm } from '@3da/core';
import type { QuadrantDirection } from './types';

export type FittedRectFace = {
  readonly centerMm: Vec3Mm;
  readonly normal: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
  readonly halfU: number;
  readonly halfV: number;
  readonly midpoints: readonly {
    readonly dir: QuadrantDirection;
    readonly label: string;
    readonly worldMm: Vec3Mm;
  }[];
};

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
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

function norm(a: Vec3): Vec3 | null {
  const l = Math.hypot(a.x, a.y, a.z);
  return l > 1e-7 ? scale(a, 1 / l) : null;
}

function vtxKey(p: Vec3Mm): string {
  const qx = Math.round(p.x * 100);
  const qy = Math.round(p.y * 100);
  const qz = Math.round(p.z * 100);
  return `${String(qx)},${String(qy)},${String(qz)}`;
}

type FaceMeshLoopData = {
  readonly normal: Vec3;
  readonly origin: Vec3Mm;
  readonly uRef: Vec3;
  readonly vRef: Vec3;
  readonly points: readonly Vec3Mm[];
};

function extractBoundaryEdges(
  positionsMm: Float32Array,
  indices: Uint32Array,
  start: number,
  count: number,
) {
  const idxBegin = Math.max(0, start) * 3;
  const idxEnd = Math.min(indices.length, (start + count) * 3);
  const edgeCounts = new Map<
    string,
    { readonly aKey: string; readonly bKey: string; count: number }
  >();
  const keyToPos = new Map<string, Vec3Mm>();
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const facePts: Vec3Mm[] = [];

  const readPos = (vi: number): Vec3Mm | null => {
    const o = vi * 3;
    if (o + 2 >= positionsMm.length) return null;
    return { x: positionsMm[o] ?? 0, y: positionsMm[o + 1] ?? 0, z: positionsMm[o + 2] ?? 0 };
  };

  for (let i = idxBegin; i + 2 < idxEnd; i += 3) {
    const p0 = readPos(indices[i] ?? 0);
    const p1 = readPos(indices[i + 1] ?? 0);
    const p2 = readPos(indices[i + 2] ?? 0);
    if (!p0 || !p1 || !p2) continue;
    facePts.push(p0, p1, p2);
    const cr = cross(sub(p1, p0), sub(p2, p0));
    nx += cr.x;
    ny += cr.y;
    nz += cr.z;
    const keys = [vtxKey(p0), vtxKey(p1), vtxKey(p2)] as const;
    const triPts = [p0, p1, p2] as const;
    for (let e = 0; e < 3; e += 1) {
      const kA = keys[e] ?? '';
      const kB = keys[(e + 1) % 3] ?? '';
      if (kA === kB) continue;
      if (!keyToPos.has(kA)) keyToPos.set(kA, triPts[e] ?? p0);
      if (!keyToPos.has(kB)) keyToPos.set(kB, triPts[(e + 1) % 3] ?? p0);
      const uKey = kA < kB ? `${kA}|${kB}` : `${kB}|${kA}`;
      const existing = edgeCounts.get(uKey);
      if (existing) existing.count += 1;
      else edgeCounts.set(uKey, { aKey: kA, bKey: kB, count: 1 });
    }
  }
  const n = norm({ x: nx, y: ny, z: nz });
  if (!n || facePts.length === 0) return null;
  return { n, facePts, edgeCounts, keyToPos };
}

function chainOuterBoundaryLoop(data: {
  readonly n: Vec3;
  readonly origin: Vec3Mm;
  readonly uRef: Vec3;
  readonly vRef: Vec3;
  readonly edgeCounts: Map<string, { readonly aKey: string; readonly bKey: string; count: number }>;
  readonly keyToPos: Map<string, Vec3Mm>;
}): FaceMeshLoopData | null {
  const adj = new Map<string, string[]>();
  for (const e of data.edgeCounts.values()) {
    if (e.count !== 1) continue;
    const la = adj.get(e.aKey) ?? [];
    la.push(e.bKey);
    adj.set(e.aKey, la);
    const lb = adj.get(e.bKey) ?? [];
    lb.push(e.aKey);
    adj.set(e.bKey, lb);
  }
  if (adj.size < 4) return null;

  const visited = new Set<string>();
  let bestLoop: Vec3Mm[] | null = null;
  let bestArea = 0;

  for (const startKey of adj.keys()) {
    if (visited.has(startKey)) continue;
    const loopKeys: string[] = [];
    let prev: string | null = null;
    let cur: string | null = startKey;
    while (cur !== null && !visited.has(cur)) {
      visited.add(cur);
      loopKeys.push(cur);
      const nexts: readonly string[] = adj.get(cur) ?? [];
      const candidate: string | undefined = nexts.find((nxt) => nxt !== prev && !visited.has(nxt));
      prev = cur;
      cur = candidate ?? null;
    }
    const lastNeighbors = cur ? [] : (adj.get(loopKeys[loopKeys.length - 1] ?? '') ?? []);
    const closes = loopKeys.length >= 4 && lastNeighbors.includes(startKey);
    if (!closes) continue;

    const pts = loopKeys
      .map((k) => data.keyToPos.get(k))
      .filter((p): p is Vec3Mm => p !== undefined);
    let twiceArea = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      if (!p || !q) continue;
      const dp = sub(p, data.origin);
      const dq = sub(q, data.origin);
      const px = dot(dp, data.uRef);
      const py = dot(dp, data.vRef);
      const qx = dot(dq, data.uRef);
      const qy = dot(dq, data.vRef);
      twiceArea += px * qy - qx * py;
    }
    const area = Math.abs(twiceArea) * 0.5;
    if (area > bestArea) {
      bestArea = area;
      bestLoop = pts;
    }
  }

  return bestLoop
    ? { normal: data.n, origin: data.origin, uRef: data.uRef, vRef: data.vRef, points: bestLoop }
    : null;
}

function simplifyCollinearLoop(raw: readonly Vec3Mm[]): Vec3Mm[] {
  let pts = [...raw];
  let changed = true;
  while (changed && pts.length >= 4) {
    changed = false;
    const next: Vec3Mm[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i += 1) {
      const prev = pts[(i - 1 + n) % n];
      const cur = pts[i];
      const nxt = pts[(i + 1) % n];
      if (!prev || !cur || !nxt) continue;
      const d1 = norm(sub(cur, prev));
      const d2 = norm(sub(nxt, cur));
      if (d1 && d2 && dot(d1, d2) > 0.998) {
        changed = true;
      } else {
        next.push(cur);
      }
    }
    pts = next;
  }
  return pts;
}

function chooseAlignedBasis(
  e0: Vec3,
  e1: Vec3,
  uRef: Vec3,
  n: Vec3,
): { readonly u: Vec3; readonly v: Vec3 } | null {
  const candidates = [e0, scale(e0, -1), e1, scale(e1, -1)] as const;
  let u = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const score = dot(c, uRef);
    const tieBetter =
      Math.abs(score - bestScore) < 1e-5 &&
      (c.x > u.x + 1e-5 || (Math.abs(c.x - u.x) < 1e-5 && c.y > u.y + 1e-5));
    if (score > bestScore + 1e-5 || tieBetter) {
      bestScore = score;
      u = c;
    }
  }
  const v = norm(cross(n, u));
  if (!v) return null;
  return { u, v };
}

function validateRectCorners(corners: readonly Vec3Mm[]): {
  readonly d0: Vec3;
  readonly d1: Vec3;
} | null {
  if (corners.length !== 4) return null;
  const dirs: Vec3[] = [];
  const lengths: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    if (!a || !b) return null;
    const seg = sub(b, a);
    const l = Math.hypot(seg.x, seg.y, seg.z);
    if (l < 0.5) return null;
    dirs.push(scale(seg, 1 / l));
    lengths.push(l);
  }
  for (let i = 0; i < 4; i += 1) {
    const dPrev = dirs[(i + 3) % 4];
    const dCur = dirs[i];
    if (!dPrev || !dCur || Math.abs(dot(dPrev, dCur)) > 0.055) return null;
  }
  const [l0 = 0, l1 = 0, l2 = 0, l3 = 0] = lengths;
  if (Math.abs(l0 - l2) / Math.max(l0, l2) > 0.02 || Math.abs(l1 - l3) / Math.max(l1, l3) > 0.02) {
    return null;
  }
  const d0 = dirs[0];
  const d1 = dirs[1];
  return d0 && d1 ? { d0, d1 } : null;
}

/**
 * Detects a planar rectangular or square face group from indexed triangle mesh data
 * and computes its center plus 4 local-plane edge-midpoint cross-section targets.
 */
export function fitRectangularFaceInLocalPlane(
  positionsMm: Float32Array,
  indices: Uint32Array,
  start: number,
  count: number,
): FittedRectFace | null {
  if (count < 2) return null;
  const extracted = extractBoundaryEdges(positionsMm, indices, start, count);
  if (!extracted) return null;
  const { n, facePts, edgeCounts, keyToPos } = extracted;
  const origin = facePts[0];
  if (!origin) return null;

  let maxSpan = 0;
  let maxPlaneDist = 0;
  for (const p of facePts) {
    const d = sub(p, origin);
    maxPlaneDist = Math.max(maxPlaneDist, Math.abs(dot(d, n)));
    maxSpan = Math.max(maxSpan, Math.hypot(d.x, d.y, d.z));
  }
  if (maxSpan < 0.5 || maxPlaneDist > Math.max(0.08, 0.015 * maxSpan)) return null;

  const upRef: Vec3 = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const uRef = norm(cross(upRef, n));
  const vRef = uRef ? norm(cross(n, uRef)) : null;
  if (!uRef || !vRef) return null;

  const loop = chainOuterBoundaryLoop({ n, origin, uRef, vRef, edgeCounts, keyToPos });
  if (!loop) return null;
  const corners = simplifyCollinearLoop(loop.points);
  const validated = validateRectCorners(corners);
  if (!validated) return null;
  const basis = chooseAlignedBasis(validated.d0, validated.d1, uRef, n);
  if (!basis) return null;
  const { u, v } = basis;
  const centerMm: Vec3Mm = {
    x: corners.reduce((acc, p) => acc + p.x, 0) * 0.25,
    y: corners.reduce((acc, p) => acc + p.y, 0) * 0.25,
    z: corners.reduce((acc, p) => acc + p.z, 0) * 0.25,
  };
  let maxU = 0;
  let maxV = 0;
  for (const c of corners) {
    const rel = sub(c, centerMm);
    maxU = Math.max(maxU, Math.abs(dot(rel, u)));
    maxV = Math.max(maxV, Math.abs(dot(rel, v)));
  }
  if (maxU < 0.25 || maxV < 0.25) return null;

  const pt = (su: number, sv: number): Vec3Mm => ({
    x: centerMm.x + u.x * su + v.x * sv,
    y: centerMm.y + u.y * su + v.y * sv,
    z: centerMm.z + u.z * su + v.z * sv,
  });

  return {
    centerMm,
    normal: n,
    u,
    v,
    halfU: maxU,
    halfV: maxV,
    midpoints: [
      { dir: 'top', label: 'Midpoint (Top)', worldMm: pt(0, maxV) },
      { dir: 'right', label: 'Midpoint (Right)', worldMm: pt(maxU, 0) },
      { dir: 'bottom', label: 'Midpoint (Bottom)', worldMm: pt(0, -maxV) },
      { dir: 'left', label: 'Midpoint (Left)', worldMm: pt(-maxU, 0) },
    ],
  };
}
