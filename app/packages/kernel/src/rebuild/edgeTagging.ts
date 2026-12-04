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

/** Computes G1 tangent-chain edgeId neighbors (within 1° at shared vertices). */
export function computeTangentChains(samples: readonly EdgeTangentSample[]): Map<number, number[]> {
  const adj = new Map<number, Set<number>>();
  for (const s of samples) {
    adj.set(s.edgeId, new Set());
  }
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    if (!a) continue;
    for (let j = i + 1; j < samples.length; j += 1) {
      const b = samples[j];
      if (!b) continue;
      if (endpointsShareTangent(a, b)) {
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
