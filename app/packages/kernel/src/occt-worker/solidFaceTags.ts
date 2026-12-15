import type { Edge, Shape3D } from 'replicad';
import type { CutFeature, ExtrudeFeature, NodeId, RevolveFeature, Vec3, Vec3Mm } from '@3da/core';
import type {
  BoundingBoxMm,
  KernelEdgeInfo,
  KernelFaceInfo,
  KernelFacePlane,
  KernelProfile2D,
} from '../protocol/types';
import {
  computeFaceXAxis,
  expectedExtrudeCandidates,
  expectedRevolveCandidates,
  matchFaceToRole,
  transformFaceInfos,
  type FaceRoleCandidate,
} from '../rebuild/faceTagging';
import {
  canonicalEdgeRef,
  computeTangentChains,
  type EdgeTangentSample,
} from '../rebuild/edgeTagging';
import {
  assignSplitRoleSuffixes,
  normalizePointInBox,
  toTopoGeomKind,
} from '../rebuild/topoNaming';
import { countUniqueTopo, inspectHighFacetCapFaces } from './fastTopoCounts';

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function shapeBoundingBox(shape: Shape3D): BoundingBoxMm {
  const [min, max] = shape.boundingBox.bounds;
  return {
    min: { x: min[0], y: min[1], z: min[2] },
    max: { x: max[0], y: max[1], z: max[2] },
  };
}

function inspectSingleFace(
  face: Shape3D['faces'][number],
  box: BoundingBoxMm,
  highFacet: boolean,
  allowExtraPlanar: boolean,
): { readonly info: KernelFaceInfo; readonly countedPlanar: boolean } {
  const faceId = face.hashCode;
  const geomType = toTopoGeomKind(face.geomType);
  if (highFacet && face.geomType !== 'PLANE') {
    return { info: { faceId, planar: false, geomType }, countedPlanar: false };
  }
  let centerVec: (typeof face)['center'] | undefined;
  let normalVec: ReturnType<(typeof face)['normalAt']> | undefined;
  try {
    if (highFacet) {
      normalVec = face.normalAt();
      const n = normalVec.toTuple();
      const normal = normalize({ x: n[0], y: n[1], z: n[2] });
      const axisAligned =
        Math.abs(normal.z) > 0.999 || Math.abs(normal.x) > 0.999 || Math.abs(normal.y) > 0.999;
      if (!axisAligned && !allowExtraPlanar) {
        return { info: { faceId, planar: true, geomType }, countedPlanar: false };
      }
      centerVec = face.center;
      const c = centerVec.toTuple();
      const centroidPt = { x: c[0], y: c[1], z: c[2] };
      const plane: KernelFacePlane = {
        originMm: centroidPt,
        normal,
        xAxis: computeFaceXAxis(normal),
      };
      return {
        info: {
          faceId,
          planar: true,
          geomType,
          normalizedCentroid: normalizePointInBox(centroidPt, box),
          plane,
        },
        countedPlanar: !axisAligned,
      };
    }
    centerVec = face.center;
    const c = centerVec.toTuple();
    const centroidPt = { x: c[0], y: c[1], z: c[2] };
    const normalizedCentroid = normalizePointInBox(centroidPt, box);
    if (face.geomType !== 'PLANE') {
      return {
        info: { faceId, planar: false, geomType, normalizedCentroid },
        countedPlanar: false,
      };
    }
    normalVec = face.normalAt();
    const n = normalVec.toTuple();
    const normal = normalize({ x: n[0], y: n[1], z: n[2] });
    const plane: KernelFacePlane = {
      originMm: centroidPt,
      normal,
      xAxis: computeFaceXAxis(normal),
    };
    return {
      info: { faceId, planar: true, geomType, normalizedCentroid, plane },
      countedPlanar: false,
    };
  } catch (err) {
    if (face.geomType === 'PLANE') throw err;
    return { info: { faceId, planar: false, geomType }, countedPlanar: false };
  } finally {
    centerVec?.delete();
    normalVec?.delete();
  }
}

/** Inspects every face of an OCCT shape, extracting geomType, normalizedCentroid, and planar planes. */
export function inspectShapeFaces(shape: Shape3D, bbox?: BoundingBoxMm): KernelFaceInfo[] {
  const box = bbox ?? shapeBoundingBox(shape);
  if (countUniqueTopo(shape, 'face') > 400) {
    return inspectHighFacetCapFaces(shape, box);
  }
  const faces = shape.faces;
  const highFacet = faces.length > 400;
  let extraPlanar = 0;
  const result: KernelFaceInfo[] = [];
  try {
    for (const face of faces) {
      const inspected = inspectSingleFace(face, box, highFacet, extraPlanar < 32);
      if (inspected.countedPlanar) extraPlanar += 1;
      result.push(inspected.info);
    }
  } finally {
    for (const face of faces) face.delete();
  }
  return result;
}

type TaggedFaceCandidate = FaceRoleCandidate & {
  readonly sourceFeatureId?: NodeId | undefined;
};

const EMPTY_USED_ROLES = new Set<string>();

function assignRolesToFaces(
  faces: readonly KernelFaceInfo[],
  candidates: readonly TaggedFaceCandidate[],
  defaultSourceFeatureId?: NodeId,
): KernelFaceInfo[] {
  if (candidates.length === 0) return [...faces];
  const tagged = faces.map((f) => {
    if (!f.planar || !f.plane) return f;
    const role = matchFaceToRole(f.plane, candidates, EMPTY_USED_ROLES);
    if (role !== undefined) {
      const matched = candidates.find((c) => c.role === role);
      const sourceFeatureId = matched?.sourceFeatureId ?? defaultSourceFeatureId;
      return {
        ...f,
        role,
        ...(sourceFeatureId !== undefined ? { sourceFeatureId } : {}),
      };
    }
    return f;
  });
  return assignSplitRoleSuffixes(tagged);
}

function assignCutFaces(
  faces: readonly KernelFaceInfo[],
  cutCandidates: readonly FaceRoleCandidate[],
  cutFeatureId: NodeId,
  targetFaces?: readonly KernelFaceInfo[],
): KernelFaceInfo[] {
  const targetCandidates: TaggedFaceCandidate[] = [];
  for (const tf of targetFaces ?? []) {
    if (tf.planar && tf.role !== undefined && tf.plane !== undefined) {
      targetCandidates.push({
        role: `${tf.sourceFeatureId ?? ''}|${tf.role}`,
        plane: tf.plane,
        sourceFeatureId: tf.sourceFeatureId,
        segStart: tf.plane.originMm,
        segEnd: tf.plane.originMm,
      });
    }
  }
  const tagged = faces.map((f) => {
    if (!f.planar || !f.plane) return f;
    const cutRole = matchFaceToRole(f.plane, cutCandidates, EMPTY_USED_ROLES);
    if (cutRole !== undefined) {
      return { ...f, role: cutRole, sourceFeatureId: cutFeatureId };
    }
    const targetKey = matchFaceToRole(f.plane, targetCandidates, EMPTY_USED_ROLES);
    if (targetKey !== undefined) {
      const sep = targetKey.indexOf('|');
      const src = sep > 0 ? targetKey.slice(0, sep) : undefined;
      const role = sep >= 0 ? targetKey.slice(sep + 1) : targetKey;
      return { ...f, role, ...(src ? { sourceFeatureId: src } : {}) };
    }
    return f;
  });
  return assignSplitRoleSuffixes(tagged);
}

/** Tags planar faces of an Extrude or Cut OCCT shape with `cap:start`, `cap:end`, `side:<entityId>`. */
export function tagExtrudeOrCutFaces(
  shape: Shape3D,
  feature: ExtrudeFeature | CutFeature,
  profile: KernelProfile2D,
  targetFaces?: readonly KernelFaceInfo[],
): KernelFaceInfo[] {
  const faces = inspectShapeFaces(shape);
  if (profile.surface === true) return faces;
  const candidates = expectedExtrudeCandidates(
    profile,
    feature.distanceMm,
    feature.direction,
    feature.kind === 'cut',
  );
  if (targetFaces !== undefined) {
    return assignCutFaces(faces, candidates, feature.id, targetFaces);
  }
  return assignRolesToFaces(faces, candidates, feature.id);
}

/** Tags planar end caps (`cap:start`, `cap:end`) of partial revolves; curved faces stay untagged. */
export function tagRevolveFaces(
  shape: Shape3D,
  feature: RevolveFeature,
  profile: KernelProfile2D,
): KernelFaceInfo[] {
  const faces = inspectShapeFaces(shape);
  const candidates = expectedRevolveCandidates(feature, profile, feature.operation === 'cut');
  return assignRolesToFaces(faces, candidates, feature.id);
}

function projectXAxisOntoNormal(xAxis: Vec3, normal: Vec3): Vec3 {
  const d = xAxis.x * normal.x + xAxis.y * normal.y + xAxis.z * normal.z;
  const px = xAxis.x - normal.x * d;
  const py = xAxis.y - normal.y * d;
  const pz = xAxis.z - normal.z * d;
  const len = Math.hypot(px, py, pz);
  return len > 1e-6 ? { x: px / len, y: py / len, z: pz / len } : computeFaceXAxis(normal);
}

/** Re-maps role tags onto a moved/rotated/scaled OCCT shape (preserving rotated local xAxis). */
export function carryRolesAfterMove(
  movedShape: Shape3D,
  prevFaces: readonly KernelFaceInfo[] | undefined,
  deltaMm: Vec3Mm,
  rotation?: {
    readonly pivotMm: Vec3Mm;
    readonly deg?: Vec3 | undefined;
    readonly scale?: Vec3 | undefined;
  },
): KernelFaceInfo[] {
  const nextFaces = inspectShapeFaces(movedShape);
  const shifted =
    transformFaceInfos(prevFaces, deltaMm, rotation?.pivotMm, rotation?.deg, rotation?.scale) ?? [];
  return matchCarriedFaces(nextFaces, shifted);
}

/** Matches live inspected faces against transformed candidate faces, preserving role & local xAxis. */
export function matchCarriedFaces(
  nextFaces: readonly KernelFaceInfo[],
  candidatesSource: readonly KernelFaceInfo[],
): KernelFaceInfo[] {
  const candidates: TaggedFaceCandidate[] = [];
  const candidateByKey = new Map<string, TaggedFaceCandidate>();
  for (const s of candidatesSource) {
    if (s.planar && s.role !== undefined && s.plane !== undefined) {
      const key = `${s.sourceFeatureId ?? ''}|${s.role}`;
      if (candidateByKey.has(key)) continue;
      const cand: TaggedFaceCandidate = {
        role: key,
        plane: s.plane,
        sourceFeatureId: s.sourceFeatureId,
        segStart: s.plane.originMm,
        segEnd: s.plane.originMm,
      };
      candidateByKey.set(key, cand);
      candidates.push(cand);
    }
  }
  if (candidates.length === 0) return [...nextFaces];
  const matchedFaces = nextFaces.map((f) => {
    if (!f.planar || !f.plane) return f;
    const key = matchFaceToRole(f.plane, candidates, EMPTY_USED_ROLES);
    if (key === undefined) return f;
    const matched = candidateByKey.get(key);
    const sep = key.indexOf('|');
    const sourceFeatureId = sep > 0 ? key.slice(0, sep) : undefined;
    const role = sep >= 0 ? key.slice(sep + 1) : key;
    const xAxis = matched
      ? projectXAxisOntoNormal(matched.plane.xAxis, f.plane.normal)
      : f.plane.xAxis;
    return {
      ...f,
      plane: { ...f.plane, xAxis },
      role,
      ...(sourceFeatureId ? { sourceFeatureId } : {}),
    };
  });
  return assignSplitRoleSuffixes(matchedFaces);
}

/** Re-maps surviving planar role tags after a Fillet or Chamfer without tagging new fillet faces. */
export function carryRolesAfterFillet(
  nextShape: Shape3D,
  prevFaces: readonly KernelFaceInfo[] | undefined,
): KernelFaceInfo[] {
  return carryRolesAfterMove(nextShape, prevFaces, { x: 0, y: 0, z: 0 });
}

type FaceTagEntry = { readonly featureId: NodeId; readonly role: string };

function collectEdgeAdjacentFaceTags(
  shape: Shape3D,
  faces: readonly KernelFaceInfo[],
  fallbackFeatureId: NodeId | null,
): Map<number, FaceTagEntry[]> {
  const faceTagById = new Map<number, FaceTagEntry>();
  for (const f of faces) {
    const featureId = f.sourceFeatureId ?? fallbackFeatureId;
    if (f.role !== undefined && featureId !== null) {
      faceTagById.set(f.faceId, { featureId, role: f.role });
    }
  }
  const edgeTags = new Map<number, FaceTagEntry[]>();
  const shapeFaces = shape.faces;
  try {
    for (const face of shapeFaces) {
      const tag = faceTagById.get(face.hashCode);
      if (!tag) continue;
      const faceEdges = face.edges;
      try {
        for (const edge of faceEdges) {
          const list = edgeTags.get(edge.hashCode) ?? [];
          if (!list.some((t) => t.featureId === tag.featureId && t.role === tag.role)) {
            list.push(tag);
            edgeTags.set(edge.hashCode, list);
          }
        }
      } finally {
        for (const edge of faceEdges) edge.delete();
      }
    }
  } finally {
    for (const face of shapeFaces) face.delete();
  }
  return edgeTags;
}

function sampleEdgeTangent(edge: Edge): EdgeTangentSample | null {
  let startVec: ReturnType<Edge['tangentAt']> | undefined;
  let endVec: ReturnType<Edge['tangentAt']> | undefined;
  let tanStart: ReturnType<Edge['tangentAt']> | undefined;
  let tanEnd: ReturnType<Edge['tangentAt']> | undefined;
  try {
    startVec = edge.startPoint;
    endVec = edge.endPoint;
    tanStart = edge.tangentAt(0);
    tanEnd = edge.tangentAt(1);
    const s = startVec.toTuple();
    const e = endVec.toTuple();
    const ts = tanStart.toTuple();
    const te = tanEnd.toTuple();
    return {
      edgeId: edge.hashCode,
      start: { x: s[0], y: s[1], z: s[2] },
      end: { x: e[0], y: e[1], z: e[2] },
      startTan: { x: ts[0], y: ts[1], z: ts[2] },
      endTan: { x: te[0], y: te[1], z: te[2] },
    };
  } catch {
    return null;
  } finally {
    startVec?.delete();
    endVec?.delete();
    tanStart?.delete();
    tanEnd?.delete();
  }
}

function buildKernelEdgeInfo(
  edgeId: number,
  tags: readonly FaceTagEntry[],
  chainIds: readonly number[] | undefined,
  sample: EdgeTangentSample | undefined,
  box: BoundingBoxMm,
  fallbackFeatureId: NodeId | null,
): KernelEdgeInfo {
  const normalizedCentroid = sample
    ? normalizePointInBox(
        {
          x: (sample.start.x + sample.end.x) / 2,
          y: (sample.start.y + sample.end.y) / 2,
          z: (sample.start.z + sample.end.z) / 2,
        },
        box,
      )
    : undefined;
  const chordTan = sample
    ? {
        x: sample.end.x - sample.start.x,
        y: sample.end.y - sample.start.y,
        z: sample.end.z - sample.start.z,
      }
    : undefined;
  const tangent =
    chordTan && Math.hypot(chordTan.x, chordTan.y, chordTan.z) > 1e-6
      ? normalize(chordTan)
      : sample
        ? normalize(sample.startTan)
        : undefined;
  const base: KernelEdgeInfo = {
    edgeId,
    ...(chainIds ? { tangentChainIds: [...chainIds] } : {}),
    ...(normalizedCentroid ? { normalizedCentroid } : {}),
    ...(tangent ? { tangent } : {}),
  };
  if (tags.length === 2 && tags[0] !== undefined && tags[1] !== undefined) {
    if (tags[0].featureId === tags[1].featureId && tags[0].role !== tags[1].role) {
      return { ...base, ...canonicalEdgeRef(tags[0].featureId, tags[0].role, tags[1].role) };
    }
    if (tags[0].featureId !== tags[1].featureId) {
      const ownerId = fallbackFeatureId ?? tags[0].featureId;
      return {
        ...base,
        ...canonicalEdgeRef(
          ownerId,
          `${tags[0].featureId}:${tags[0].role}`,
          `${tags[1].featureId}:${tags[1].role}`,
        ),
      };
    }
  }
  return base;
}

/**
 * Inspects every edge of an OCCT shape, tagging edges shared by two role-tagged faces of the
 * same feature with `{ featureId, roleA, roleB }` and computing G1 tangent chains.
 */
export function inspectShapeEdges(
  shape: Shape3D,
  faces: readonly KernelFaceInfo[],
  fallbackFeatureId: NodeId | null,
  bbox?: BoundingBoxMm,
): KernelEdgeInfo[] {
  if (faces.length > 400 || countUniqueTopo(shape, 'edge') > 600) {
    return [];
  }
  const box = bbox ?? shapeBoundingBox(shape);
  const edgeTags = collectEdgeAdjacentFaceTags(shape, faces, fallbackFeatureId);
  const edges = shape.edges;
  const highEdge = edges.length > 600;
  const edgeIds: number[] = [];
  const samples: EdgeTangentSample[] = [];
  const sampleById = new Map<number, EdgeTangentSample>();
  try {
    for (const edge of edges) {
      edgeIds.push(edge.hashCode);
      if (!highEdge) {
        const sample = sampleEdgeTangent(edge);
        if (sample !== null) {
          samples.push(sample);
          sampleById.set(sample.edgeId, sample);
        }
      }
    }
  } finally {
    for (const edge of edges) edge.delete();
  }
  const chains = highEdge ? new Map<number, number[]>() : computeTangentChains(samples);
  return edgeIds.map((edgeId) =>
    buildKernelEdgeInfo(
      edgeId,
      edgeTags.get(edgeId) ?? [],
      chains.get(edgeId),
      sampleById.get(edgeId),
      box,
      fallbackFeatureId,
    ),
  );
}
