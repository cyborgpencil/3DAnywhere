import type { EdgeRef, NodeId, TopoGeomKind, TopoSignature, Vec3, Vec3Mm } from '@3da/core';
import type {
  BoundingBoxMm,
  FeatureBrokenRef,
  KernelEdgeInfo,
  KernelFaceInfo,
} from '../protocol/types';
import { edgeRefKey, findEdgeInfoByRef } from './edgeTagging';

const ZERO_TOL = 1e-6;
const MIN_ALIGNMENT_DOT = 0.94;
const MAX_NORM_CENTROID_DIST = 0.45;

function vecDist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function unitVec(v: Vec3): Vec3 | null {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-9 ? null : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Normalizes a world-space point into `[0, 1]^3` relative to a solid's bounding box. */
export function normalizePointInBox(pt: Vec3Mm, bbox: BoundingBoxMm): Vec3 {
  const sx = bbox.max.x - bbox.min.x;
  const sy = bbox.max.y - bbox.min.y;
  const sz = bbox.max.z - bbox.min.z;
  return {
    x: sx > ZERO_TOL ? (pt.x - bbox.min.x) / sx : 0.5,
    y: sy > ZERO_TOL ? (pt.y - bbox.min.y) / sy : 0.5,
    z: sz > ZERO_TOL ? (pt.z - bbox.min.z) / sz : 0.5,
  };
}

/** Strips any `#<index>` split-fragment suffix from a face role name. */
export function baseRoleName(role: string): string {
  return role.replace(/#\d+$/, '');
}

function compareByCentroid(a: KernelFaceInfo, b: KernelFaceInfo): number {
  const ca = a.normalizedCentroid ?? a.plane?.originMm ?? { x: 0, y: 0, z: 0 };
  const cb = b.normalizedCentroid ?? b.plane?.originMm ?? { x: 0, y: 0, z: 0 };
  if (Math.abs(ca.x - cb.x) > 1e-5) return ca.x - cb.x;
  if (Math.abs(ca.y - cb.y) > 1e-5) return ca.y - cb.y;
  if (Math.abs(ca.z - cb.z) > 1e-5) return ca.z - cb.z;
  return a.faceId - b.faceId;
}

/**
 * Disambiguates multiple coplanar faces sharing `(sourceFeatureId, baseRole)` by appending
 * deterministic centroid-ordered `#0`, `#1`, ... suffixes. Single faces keep their clean role name.
 */
export function assignSplitRoleSuffixes(faces: readonly KernelFaceInfo[]): KernelFaceInfo[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i < faces.length; i += 1) {
    const f = faces[i];
    if (!f || f.role === undefined) continue;
    const key = `${f.sourceFeatureId ?? ''}|${baseRoleName(f.role)}`;
    const list = groups.get(key) ?? [];
    list.push(i);
    groups.set(key, list);
  }
  const next = [...faces];
  for (const idxs of groups.values()) {
    if (idxs.length <= 1) continue;
    const sorted = [...idxs].sort((ia, ib) => {
      const fa = faces[ia];
      const fb = faces[ib];
      if (!fa || !fb) return ia - ib;
      return compareByCentroid(fa, fb);
    });
    for (let rank = 0; rank < sorted.length; rank += 1) {
      const idx = sorted[rank];
      const face = idx !== undefined ? next[idx] : undefined;
      if (idx === undefined || !face || face.role === undefined) continue;
      next[idx] = {
        ...face,
        role: `${baseRoleName(face.role)}#${String(rank)}`,
        splitIndex: rank,
      };
    }
  }
  return next;
}

/** Maps a replicad/OCCT face `geomType` string to `TopoGeomKind`. */
export function toTopoGeomKind(raw: string | undefined): TopoGeomKind {
  switch (raw) {
    case 'PLANE':
      return 'plane';
    case 'CYLINDER':
      return 'cylinder';
    case 'CONE':
      return 'cone';
    case 'SPHERE':
      return 'sphere';
    case 'TORUS':
      return 'torus';
    default:
      return 'other';
  }
}

/** Builds a compact Schema 15 topological fingerprint from inspected face metadata. */
export function buildTopoSignatureForFace(face: KernelFaceInfo): TopoSignature {
  return {
    version: 1,
    ...(face.geomType !== undefined
      ? { geomType: face.geomType }
      : face.planar
        ? { geomType: 'plane' as const }
        : {}),
    ...(face.plane?.normal ? { normal: { ...face.plane.normal } } : {}),
    ...(face.normalizedCentroid ? { normalizedCentroid: { ...face.normalizedCentroid } } : {}),
    ...(face.splitIndex !== undefined ? { splitIndex: face.splitIndex } : {}),
  };
}

/** Builds a compact Schema 15 topological fingerprint from inspected edge metadata. */
export function buildTopoSignatureForEdge(edge: KernelEdgeInfo): TopoSignature {
  const roles = [edge.roleA, edge.roleB].filter((r): r is string => r !== undefined);
  return {
    version: 1,
    ...(edge.tangent ? { normal: { ...edge.tangent } } : {}),
    ...(edge.normalizedCentroid ? { normalizedCentroid: { ...edge.normalizedCentroid } } : {}),
    ...(roles.length > 0 ? { adjacentRoles: roles } : {}),
  };
}

function scoreFaceCandidate(
  face: KernelFaceInfo,
  refFeatureId: NodeId,
  topo: TopoSignature | undefined,
): number {
  let score = face.sourceFeatureId === refFeatureId ? 0 : 0.35;
  if (topo?.splitIndex !== undefined && face.splitIndex !== undefined) {
    score += face.splitIndex === topo.splitIndex ? 0 : 0.25;
  }
  if (topo?.normalizedCentroid && face.normalizedCentroid) {
    score += vecDist(topo.normalizedCentroid, face.normalizedCentroid);
  }
  if (topo?.normal && face.plane?.normal) {
    const nA = unitVec(topo.normal);
    const nB = unitVec(face.plane.normal);
    if (nA && nB) score += Math.max(0, 1 - vecDot(nA, nB)) * 2;
  }
  return score;
}

/**
 * Multi-tier face resolution: exact `(featureId, role)` -> split-family `#0/#1` match ->
 * normalized geometric-topological signature fallback when an upstream edit splits or shifts faces.
 */
export function resolveTopoFace(
  ref: {
    readonly featureId: NodeId;
    readonly role: string;
    readonly topo?: TopoSignature | undefined;
  },
  faces: readonly KernelFaceInfo[] | undefined,
  targetFeatureId?: NodeId | null,
): KernelFaceInfo | undefined {
  if (!faces || faces.length === 0) return undefined;
  const exact = faces.find((f) => f.role === ref.role && f.sourceFeatureId === ref.featureId);
  if (exact) return exact;
  if (targetFeatureId === ref.featureId) {
    const legacy = faces.find((f) => f.role === ref.role && f.sourceFeatureId === undefined);
    if (legacy) return legacy;
  }

  const wantedBase = baseRoleName(ref.role);
  const splitCandidates = faces.filter(
    (f) =>
      f.role !== undefined &&
      baseRoleName(f.role) === wantedBase &&
      (f.sourceFeatureId === ref.featureId ||
        (f.sourceFeatureId === undefined && targetFeatureId === ref.featureId)),
  );
  if (splitCandidates.length > 0) {
    return [...splitCandidates].sort(
      (a, b) =>
        scoreFaceCandidate(a, ref.featureId, ref.topo) -
        scoreFaceCandidate(b, ref.featureId, ref.topo),
    )[0];
  }

  const topo = ref.topo;
  if (!topo) return undefined;
  let best: KernelFaceInfo | undefined;
  let bestScore = Infinity;
  for (const face of faces) {
    if (topo.geomType && face.geomType && face.geomType !== topo.geomType) continue;
    if (topo.normal && face.plane?.normal) {
      const nA = unitVec(topo.normal);
      const nB = unitVec(face.plane.normal);
      if (nA && nB && vecDot(nA, nB) < MIN_ALIGNMENT_DOT) continue;
    }
    if (topo.normalizedCentroid && face.normalizedCentroid) {
      if (vecDist(topo.normalizedCentroid, face.normalizedCentroid) > MAX_NORM_CENTROID_DIST) {
        continue;
      }
    } else if (face.sourceFeatureId !== ref.featureId) {
      continue;
    }
    const score = scoreFaceCandidate(face, ref.featureId, topo);
    if (score < bestScore) {
      bestScore = score;
      best = face;
    }
  }
  return best;
}

function edgeBasePair(roleA: string, roleB: string): readonly [string, string] {
  const a = baseRoleName(roleA);
  const b = baseRoleName(roleB);
  return a <= b ? [a, b] : [b, a];
}

function scoreEdgeCandidate(edge: KernelEdgeInfo, ref: EdgeRef): number {
  let score = edge.featureId === ref.featureId ? 0 : 0.35;
  const topo = ref.topo;
  if (topo?.normalizedCentroid && edge.normalizedCentroid) {
    score += vecDist(topo.normalizedCentroid, edge.normalizedCentroid);
  }
  if (topo?.normal && edge.tangent) {
    const tA = unitVec(topo.normal);
    const tB = unitVec(edge.tangent);
    if (tA && tB) score += Math.max(0, 1 - Math.abs(vecDot(tA, tB))) * 2;
  }
  return score;
}

/**
 * Multi-tier edge resolution: exact canonical `EdgeRef` -> split-face base-role pair match ->
 * normalized geometric-topological fallback when upstream edits split or resize adjacent faces.
 */
export function resolveTopoEdge(
  ref: EdgeRef,
  edges: readonly KernelEdgeInfo[] | undefined,
): KernelEdgeInfo | undefined {
  if (!edges || edges.length === 0) return undefined;
  const exact = findEdgeInfoByRef(edges, ref);
  if (exact) return exact;

  const [wantA, wantB] = edgeBasePair(ref.roleA, ref.roleB);
  const familyCandidates = edges.filter((e) => {
    if (e.featureId !== ref.featureId || !e.roleA || !e.roleB) return false;
    const [gotA, gotB] = edgeBasePair(e.roleA, e.roleB);
    return gotA === wantA && gotB === wantB;
  });
  if (familyCandidates.length > 0) {
    return [...familyCandidates].sort(
      (a, b) => scoreEdgeCandidate(a, ref) - scoreEdgeCandidate(b, ref),
    )[0];
  }

  const topo = ref.topo;
  if (!topo) return undefined;
  let best: KernelEdgeInfo | undefined;
  let bestScore = Infinity;
  const refCanon = edgeRefKey(ref);
  for (const edge of edges) {
    if (
      edge.featureId &&
      edge.roleA &&
      edge.roleB &&
      edgeRefKey({ featureId: edge.featureId, roleA: edge.roleA, roleB: edge.roleB }) === refCanon
    ) {
      return edge;
    }
    if (topo.normal && edge.tangent) {
      const tA = unitVec(topo.normal);
      const tB = unitVec(edge.tangent);
      if (tA && tB && Math.abs(vecDot(tA, tB)) < MIN_ALIGNMENT_DOT) continue;
    }
    if (topo.normalizedCentroid && edge.normalizedCentroid) {
      if (vecDist(topo.normalizedCentroid, edge.normalizedCentroid) > MAX_NORM_CENTROID_DIST) {
        continue;
      }
    } else if (edge.featureId !== ref.featureId) {
      continue;
    }
    let score = scoreEdgeCandidate(edge, ref);
    if (edge.roleA && edge.roleB) {
      const [gotA, gotB] = edgeBasePair(edge.roleA, edge.roleB);
      if (gotA === wantA || gotB === wantB || gotA === wantB || gotB === wantA) {
        score -= 0.1;
      }
    }
    if (score < bestScore) {
      bestScore = score;
      best = edge;
    }
  }
  return best;
}

/**
 * Computes the upstream cache hash prefix for `featureId` using only its DAG parents' cache keys
 * so independent branches keep cache hits (`cached: true`) when unrelated features change.
 */
export function computeDagFeaturePrevHash(
  featureId: NodeId,
  dagParents: Readonly<Record<NodeId, readonly NodeId[]>> | undefined,
  keyByFeature: ReadonlyMap<NodeId, string>,
  fallbackPrevHash: string,
): string {
  const parents = dagParents?.[featureId];
  if (parents === undefined) return fallbackPrevHash;
  if (parents.length === 0) return 'dag:root';
  const parts = [...parents]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((p) => `${p}=${keyByFeature.get(p) ?? 'missing'}`);
  return `dag:${parts.join('|')}`;
}

/** Classifies a kernel rebuild failure into a structured broken-reference category. */
export function classifyBrokenRef(error: {
  readonly code?: string | undefined;
  readonly message: string;
}): FeatureBrokenRef | undefined {
  if (error.code !== 'not-found' && error.code !== 'invalid-input') {
    return undefined;
  }
  const msg = error.message;
  let kind: FeatureBrokenRef['kind'] | null = null;
  if (/\bedges?\b/i.test(msg)) kind = 'edge';
  else if (/\bfaces?\b|\bplane\b/i.test(msg)) kind = 'face';
  else if (/\bprofile\b|\bsketch\b/i.test(msg)) kind = 'sketch';
  else if (/\baxis\b/i.test(msg)) kind = 'axis';
  else if (/\bbody\b|\btarget\b/i.test(msg)) kind = 'body';
  return kind ? { kind, refLabel: kind, reason: msg } : undefined;
}
