import type { EdgeRef, NodeId, Vec3, Vec3Mm } from '@3da/core';
import type { KernelEdgeInfo } from '../protocol/types';

export type EdgeTangentSample = {
  readonly edgeId: number;
  readonly start: Vec3Mm;
  readonly end: Vec3Mm;
  readonly startTan: Vec3;
  readonly endTan: Vec3;
};

const VERTEX_MATCH_TOL_MM = 1e-4;
const TANGENT_COS_TOL = Math.cos(Math.PI / 180);

/** Canonicalizes an edge reference with `roleA <= roleB` so edge identity is order-independent. */
export function canonicalEdgeRef(featureId: NodeId, role1: string, role2: string): EdgeRef {
  return role1 <= role2
    ? { featureId, roleA: role1, roleB: role2 }
    : { featureId, roleA: role2, roleB: role1 };
}

/** Stable string key for an EdgeRef. */
export function edgeRefKey(ref: EdgeRef): string {
  const canon = canonicalEdgeRef(ref.featureId, ref.roleA, ref.roleB);
  return `${canon.featureId}|${canon.roleA}|${canon.roleB}`;
}

export function sameEdgeRef(a: EdgeRef, b: EdgeRef): boolean {
  return edgeRefKey(a) === edgeRefKey(b);
}

function distMm(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function unitVec(v: Vec3): Vec3 | null {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-9 ? null : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function endpointsShareTangent(a: EdgeTangentSample, b: EdgeTangentSample): boolean {
  const aStart = unitVec(a.startTan);
  const aEnd = unitVec(a.endTan);
  const bStart = unitVec(b.startTan);
  const bEnd = unitVec(b.endTan);
  if (!aStart || !aEnd || !bStart || !bEnd) return false;

  // Traversal-aligned check: at a shared vertex, incoming tangent of one matches outgoing of other,
  // or if orientations oppose, both end or both start tangents point opposite (-dot > cos(1°)).
  if (distMm(a.end, b.start) <= VERTEX_MATCH_TOL_MM && dot(aEnd, bStart) >= TANGENT_COS_TOL) {
    return true;
  }
  if (distMm(a.start, b.end) <= VERTEX_MATCH_TOL_MM && dot(aStart, bEnd) >= TANGENT_COS_TOL) {
    return true;
  }
  if (distMm(a.end, b.end) <= VERTEX_MATCH_TOL_MM && dot(aEnd, bEnd) <= -TANGENT_COS_TOL) {
    return true;
  }
  if (distMm(a.start, b.start) <= VERTEX_MATCH_TOL_MM && dot(aStart, bStart) <= -TANGENT_COS_TOL) {
    return true;
  }
  return false;
}

function pushPointToBuckets(buckets: Map<string, number[]>, p: Vec3Mm, sampleIndex: number): void {
  const bx = Math.floor(p.x * 1000);
  const by = Math.floor(p.y * 1000);
  const bz = Math.floor(p.z * 1000);
  const key = `${String(bx)},${String(by)},${String(bz)}`;
  let list = buckets.get(key);
  if (!list) {
    list = [];
    buckets.set(key, list);
  }
  list.push(sampleIndex);
}

function addNeighborCandidates(
  buckets: ReadonlyMap<string, readonly number[]>,
  p: Vec3Mm,
  minIndex: number,
  out: Set<number>,
): void {
  const sx = p.x * 1000;
  const sy = p.y * 1000;
  const sz = p.z * 1000;
  const bx = Math.floor(sx);
  const by = Math.floor(sy);
  const bz = Math.floor(sz);
  const tolCells = VERTEX_MATCH_TOL_MM * 1000 + 1e-6;
  const fx = sx - bx;
  const fy = sy - by;
  const fz = sz - bz;
  const dxs = fx <= tolCells ? [-1, 0] : fx >= 1 - tolCells ? [0, 1] : [0];
  const dys = fy <= tolCells ? [-1, 0] : fy >= 1 - tolCells ? [0, 1] : [0];
  const dzs = fz <= tolCells ? [-1, 0] : fz >= 1 - tolCells ? [0, 1] : [0];
  for (const dx of dxs) {
    for (const dy of dys) {
      for (const dz of dzs) {
        const list = buckets.get(`${String(bx + dx)},${String(by + dy)},${String(bz + dz)}`);
        if (!list) continue;
        for (const idx of list) {
          if (idx > minIndex) out.add(idx);
        }
      }
    }
  }
}

/** Computes G1 tangent-chain edgeId neighbors (within 1° at shared vertices) in O(E) time. */
export function computeTangentChains(samples: readonly EdgeTangentSample[]): Map<number, number[]> {
  const adj = new Map<number, Set<number>>();
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (!s) continue;
    adj.set(s.edgeId, new Set());
    pushPointToBuckets(buckets, s.start, i);
    pushPointToBuckets(buckets, s.end, i);
  }
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    if (!a) continue;
    const candidates = new Set<number>();
    addNeighborCandidates(buckets, a.start, i, candidates);
    addNeighborCandidates(buckets, a.end, i, candidates);
    for (const j of candidates) {
      const b = samples[j];
      if (b && endpointsShareTangent(a, b)) {
        adj.get(a.edgeId)?.add(b.edgeId);
        adj.get(b.edgeId)?.add(a.edgeId);
      }
    }
  }
  const chains = new Map<number, number[]>();
  const visited = new Set<number>();
  for (const s of samples) {
    if (visited.has(s.edgeId)) continue;
    const component: number[] = [];
    const stack = [s.edgeId];
    visited.add(s.edgeId);
    while (stack.length > 0) {
      const cur = stack.pop();
      if (cur === undefined) continue;
      component.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          stack.push(nxt);
        }
      }
    }
    if (component.length > 1) {
      for (const id of component) {
        chains.set(
          id,
          component.filter((other) => other !== id),
        );
      }
    }
  }
  return chains;
}

/** Finds an EdgeRef's matching KernelEdgeInfo entry on a shape. */
export function findEdgeInfoByRef(
  edges: readonly KernelEdgeInfo[] | undefined,
  ref: EdgeRef,
): KernelEdgeInfo | undefined {
  if (!edges) return undefined;
  const target = edgeRefKey(ref);
  return edges.find(
    (e) =>
      e.featureId !== undefined &&
      e.roleA !== undefined &&
      e.roleB !== undefined &&
      edgeRefKey({ featureId: e.featureId, roleA: e.roleA, roleB: e.roleB }) === target,
  );
}
