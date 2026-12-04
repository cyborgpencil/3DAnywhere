import type { Shape3D } from 'replicad';
import type { CutFeature, ExtrudeFeature, Vec3, Vec3Mm } from '@3da/core';
import type { KernelFaceInfo, KernelFacePlane, KernelProfile2D } from '../protocol/types';
import {
  computeFaceXAxis,
  expectedExtrudeCandidates,
  matchFaceToRole,
  translateFaceInfos,
  type FaceRoleCandidate,
} from '../rebuild/faceTagging';

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Inspects every face of an OCCT shape, extracting planar face planes and disposing wrappers. */
export function inspectShapeFaces(shape: Shape3D): KernelFaceInfo[] {
  const faces = shape.faces;
  const result: KernelFaceInfo[] = [];
  try {
    for (const face of faces) {
      const faceId = face.hashCode;
      if (face.geomType !== 'PLANE') {
        result.push({ faceId, planar: false });
        continue;
      }
      const centerVec = face.center;
      const normalVec = face.normalAt();
      try {
        const c = centerVec.toTuple();
        const n = normalVec.toTuple();
        const normal = normalize({ x: n[0], y: n[1], z: n[2] });
        const plane: KernelFacePlane = {
          originMm: { x: c[0], y: c[1], z: c[2] },
          normal,
          xAxis: computeFaceXAxis(normal),
        };
        result.push({ faceId, planar: true, plane });
      } finally {
        centerVec.delete();
        normalVec.delete();
      }
    }
  } finally {
    for (const face of faces) face.delete();
  }
  return result;
}

function assignRolesToFaces(
  faces: readonly KernelFaceInfo[],
  candidates: readonly FaceRoleCandidate[],
): KernelFaceInfo[] {
  if (candidates.length === 0) return [...faces];
  const usedRoles = new Set<string>();
  return faces.map((f) => {
    if (!f.planar || !f.plane) return f;
    const role = matchFaceToRole(f.plane, candidates, usedRoles);
    if (role !== undefined) {
      usedRoles.add(role);
      return { ...f, role };
    }
    return f;
  });
}

/** Tags planar faces of an Extrude or Cut OCCT shape with `cap:start`, `cap:end`, `side:<entityId>`. */
export function tagExtrudeOrCutFaces(
  shape: Shape3D,
  feature: ExtrudeFeature | CutFeature,
  profile: KernelProfile2D,
): KernelFaceInfo[] {
  const faces = inspectShapeFaces(shape);
  if (profile.surface === true) return faces;
  const candidates = expectedExtrudeCandidates(
    profile,
    feature.distanceMm,
    feature.direction,
    feature.kind === 'cut',
  );
  return assignRolesToFaces(faces, candidates);
}

/** Re-maps role tags onto a translated OCCT shape (since `translate()` allocates new `hashCode`s). */
export function carryRolesAfterMove(
  movedShape: Shape3D,
  prevFaces: readonly KernelFaceInfo[] | undefined,
  deltaMm: Vec3Mm,
): KernelFaceInfo[] {
  const nextFaces = inspectShapeFaces(movedShape);
  const shifted = translateFaceInfos(prevFaces, deltaMm) ?? [];
  const candidates: FaceRoleCandidate[] = [];
  for (const f of shifted) {
    if (f.planar && f.role !== undefined && f.plane !== undefined) {
      candidates.push({ role: f.role, plane: f.plane });
    }
  }
  return assignRolesToFaces(nextFaces, candidates);
}
