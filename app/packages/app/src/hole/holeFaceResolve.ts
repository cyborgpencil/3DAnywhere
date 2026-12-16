import type { CameraState, NodeId, ProjectDocument, Vec2Mm, Vec3Mm } from '@3da/core';
import {
  formatFriendlyFaceName,
  orthonormalizeHolePlane,
  type HoleFacePlane,
} from '../../../features/hole/src/index';
import {
  collectHistoryTaggedFaces,
  formatFaceRoleLabel,
  matchPickedFace,
} from '../../../features/sketch-on-face/src/index';
import { pickFacePointAt } from '../model/pickFaceAdapter';
import { attachFaceTopoSignature } from '../model/pickFaceTopo';
import type { BodyMeshView } from '../model/rebuildController';
import type { WorldViewModule } from '../world/worldViewLoader';
import { getLoadedHoleFeature } from './holeFeatureLoader';
import type { HoleSessionDeps } from './useHoleSession';

function roundCoordMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Projects a 3D world point onto a face plane's local 2D frame (mm). */
export function worldToFace2D(plane: HoleFacePlane, worldMm: Vec3Mm): Vec2Mm {
  const nLen = Math.hypot(plane.normal.x, plane.normal.y, plane.normal.z) || 1;
  const nx = plane.normal.x / nLen;
  const ny = plane.normal.y / nLen;
  const nz = plane.normal.z / nLen;
  const xLen = Math.hypot(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z) || 1;
  const xx = plane.xAxis.x / xLen;
  const xy = plane.xAxis.y / xLen;
  const xz = plane.xAxis.z / xLen;
  const yx = ny * xz - nz * xy;
  const yy = nz * xx - nx * xz;
  const yz = nx * xy - ny * xx;
  const dx = worldMm.x - plane.originMm.x;
  const dy = worldMm.y - plane.originMm.y;
  const dz = worldMm.z - plane.originMm.z;
  return {
    x: roundCoordMm(dx * xx + dy * xy + dz * xz),
    y: roundCoordMm(dx * yx + dy * yy + dz * yz),
  };
}

/** Finds a feature display name in the active component or any component in `doc`. */
export function findFeatureName(doc: ProjectDocument, featureId: NodeId): string | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return undefined;
}

export function computeMeshBoundsMm(
  positionsMm: Float32Array,
): { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined {
  if (positionsMm.length < 3) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    const x = positionsMm[i] ?? 0;
    const y = positionsMm[i + 1] ?? 0;
    const z = positionsMm[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return minX <= maxX
    ? { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } }
    : undefined;
}

export function findSolidBboxForBody(
  meshes: readonly {
    readonly featureId: NodeId | null;
    readonly mesh: { readonly positionsMm: Float32Array };
  }[],
  targetBodyId: NodeId | null,
): { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined {
  const match =
    (targetBodyId ? meshes.find((m) => m.featureId === targetBodyId) : undefined) ?? meshes[0];
  return match ? computeMeshBoundsMm(match.mesh.positionsMm) : undefined;
}

function estimateCurvedFacePlaneAtHit(
  mesh: BodyMeshView['mesh'],
  faceId: number,
  hitPointMm: Vec3Mm,
): HoleFacePlane {
  const group = mesh.faceGroups?.find((g) => g.faceId === faceId);
  const pos = mesh.positionsMm;
  const idx = mesh.indices;
  let bestDistSq = Infinity;
  let normal = { x: 0, y: 0, z: 1 };
  const startTri = group ? Math.floor(group.start / 3) : 0;
  const endTri = group ? Math.floor((group.start + group.count) / 3) : mesh.triangleCount;
  for (let t = startTri; t < endTri; t += 1) {
    const i0 = (idx[t * 3] ?? 0) * 3;
    const i1 = (idx[t * 3 + 1] ?? 0) * 3;
    const i2 = (idx[t * 3 + 2] ?? 0) * 3;
    const ax = pos[i0] ?? 0;
    const ay = pos[i0 + 1] ?? 0;
    const az = pos[i0 + 2] ?? 0;
    const bx = pos[i1] ?? 0;
    const by = pos[i1 + 1] ?? 0;
    const bz = pos[i1 + 2] ?? 0;
    const cx = pos[i2] ?? 0;
    const cy = pos[i2 + 1] ?? 0;
    const cz = pos[i2 + 2] ?? 0;
    const mx = (ax + bx + cx) / 3;
    const my = (ay + by + cy) / 3;
    const mz = (az + bz + cz) / 3;
    const dSq =
      (mx - hitPointMm.x) * (mx - hitPointMm.x) +
      (my - hitPointMm.y) * (my - hitPointMm.y) +
      (mz - hitPointMm.z) * (mz - hitPointMm.z);
    if (dSq < bestDistSq) {
      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        bestDistSq = dSq;
        normal = { x: nx / len, y: ny / len, z: nz / len };
      }
    }
  }
  return orthonormalizeHolePlane({
    originMm: hitPointMm,
    normal,
    xAxis: Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 },
  });
}

function matchPlanarOrDirectFace(
  deps: HoleSessionDeps,
  solid: BodyMeshView,
  faceId: number,
  targetBodyId: NodeId,
  pointMm: Vec3Mm,
  targetBboxMm: { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined,
) {
  const group = solid.mesh.faceGroups?.find((g) => g.faceId === faceId);
  if (group?.planar !== true || !group.plane) return null;
  const history = collectHistoryTaggedFaces(deps.doc, deps.lastRebuild, solid.featureId);
  const match = matchPickedFace(group.plane, history);
  if (match) {
    const featureName = findFeatureName(deps.doc, match.featureId) ?? 'Feature';
    const plane = orthonormalizeHolePlane(match.plane);
    return {
      status: 'ok' as const,
      face: attachFaceTopoSignature(
        { kind: 'face' as const, featureId: match.featureId, role: match.role },
        deps.lastRebuild,
        solid.featureId,
        faceId,
      ),
      targetBodyId: solid.featureId ?? match.featureId,
      directFacePlane: null,
      faceLabel: formatFaceRoleLabel(match.role, featureName, plane),
      plane,
      pointMm,
      targetBboxMm,
    };
  }
  const directPlane = orthonormalizeHolePlane(group.plane);
  const owner = solid.featureId ? (findFeatureName(deps.doc, solid.featureId) ?? 'Body') : 'Body';
  return {
    status: 'ok' as const,
    face: attachFaceTopoSignature(
      { kind: 'face' as const, featureId: targetBodyId, role: `direct:${String(faceId)}` },
      deps.lastRebuild,
      solid.featureId,
      faceId,
    ),
    targetBodyId,
    directFacePlane: directPlane,
    faceLabel: formatFriendlyFaceName(directPlane.normal, owner),
    plane: directPlane,
    pointMm,
    targetBboxMm,
  };
}

/** Resolves any picked planar, rotated, untagged, or curved face on a body into an oriented Hole face frame. */
export function resolvePickedHoleFace(
  deps: HoleSessionDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
) {
  const hit = pickFacePointAt(worldView, {
    camera: deps.camera,
    viewport: deps.viewport,
    point: pointPx,
    solids: deps.solids,
  });
  if (!hit || hit.ref.faceId === undefined) return null;
  const solid = deps.meshes.find((s) => s.handleId === hit.ref.handleId);
  if (!solid) return null;
  const targetBodyId = solid.featureId ?? deps.features[0]?.id ?? 'body-0';
  const targetBboxMm = computeMeshBoundsMm(solid.mesh.positionsMm);

  const liveShape = deps.lastRebuild?.shapes.find(
    (s) =>
      s.handleId === solid.handleId ||
      (solid.featureId !== null && s.featureId === solid.featureId),
  );
  const liveFaceById = liveShape?.faces?.find(
    (f) => f.faceId === hit.ref.faceId && f.planar && f.plane !== undefined,
  );
  if (liveFaceById?.plane && liveFaceById.role) {
    const srcId = liveFaceById.sourceFeatureId ?? solid.featureId ?? targetBodyId;
    const featureName = findFeatureName(deps.doc, srcId) ?? 'Body';
    const plane = orthonormalizeHolePlane(liveFaceById.plane);
    return {
      status: 'ok' as const,
      face: attachFaceTopoSignature(
        { kind: 'face' as const, featureId: srcId, role: liveFaceById.role },
        deps.lastRebuild,
        solid.featureId,
        hit.ref.faceId,
      ),
      targetBodyId,
      directFacePlane: null,
      faceLabel: formatFaceRoleLabel(liveFaceById.role, featureName, plane),
      plane,
      pointMm: hit.pointMm,
      targetBboxMm,
    };
  }
  const planarRes = matchPlanarOrDirectFace(
    deps,
    solid,
    hit.ref.faceId,
    targetBodyId,
    hit.pointMm,
    targetBboxMm,
  );
  if (planarRes) return planarRes;

  const curvedPlane = estimateCurvedFacePlaneAtHit(solid.mesh, hit.ref.faceId, hit.pointMm);
  const owner = solid.featureId ? (findFeatureName(deps.doc, solid.featureId) ?? 'Body') : 'Body';
  return {
    status: 'ok' as const,
    face: {
      kind: 'face' as const,
      featureId: targetBodyId,
      role: `curved:${String(hit.ref.faceId)}`,
    },
    targetBodyId,
    directFacePlane: curvedPlane,
    faceLabel: `${owner} · curved face`,
    plane: curvedPlane,
    pointMm: hit.pointMm,
    targetBboxMm,
  };
}

/** Resolves a cylindrical boss face click for `external-thread` mode. */
export function resolvePickedCylinderBoss(
  deps: HoleSessionDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
) {
  const hit = pickFacePointAt(worldView, {
    camera: deps.camera,
    viewport: deps.viewport,
    point: pointPx,
    solids: deps.solids,
  });
  if (!hit || hit.ref.faceId === undefined) return null;
  const solid = deps.meshes.find((s) => s.handleId === hit.ref.handleId);
  if (!solid) return null;
  const loaded = getLoadedHoleFeature();
  const cylinderAxis = loaded?.estimateCylinderFromFaceGroup(
    solid.mesh,
    hit.ref.faceId,
    hit.pointMm,
  );
  if (!cylinderAxis) return null;
  const targetBodyId = solid.featureId ?? deps.features[0]?.id ?? 'body-0';
  const owner = solid.featureId ? (findFeatureName(deps.doc, solid.featureId) ?? 'Body') : 'Body';
  const plane = orthonormalizeHolePlane({
    originMm: cylinderAxis.originMm,
    normal: {
      x: -cylinderAxis.axis.x,
      y: -cylinderAxis.axis.y,
      z: -cylinderAxis.axis.z,
    },
    xAxis: Math.abs(cylinderAxis.axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 },
  });
  return {
    face: attachFaceTopoSignature(
      { kind: 'face' as const, featureId: targetBodyId, role: `cyl:${String(hit.ref.faceId)}` },
      deps.lastRebuild,
      solid.featureId,
      hit.ref.faceId,
    ),
    targetBodyId,
    directFacePlane: plane,
    faceLabel: `${owner} · Cylinder Ø ${String(roundCoordMm(cylinderAxis.radiusMm * 2))} mm`,
    plane,
    cylinderAxis,
  };
}

/** Projects a screen pointer coordinate onto `plane` to reposition a placed hole smoothly. */
export function projectPointerOntoHolePlane(
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  plane: HoleFacePlane,
  pointPx: { readonly x: number; readonly y: number },
  bypassSnap: boolean,
): Vec2Mm | null {
  const ray = worldView.screenRayAt(pointPx, camera, viewport);
  const n = orthonormalizeHolePlane(plane).normal;
  const denom = ray.dir.x * n.x + ray.dir.y * n.y + ray.dir.z * n.z;
  if (Math.abs(denom) < 1e-4) return null;
  const num =
    (plane.originMm.x - ray.origin.x) * n.x +
    (plane.originMm.y - ray.origin.y) * n.y +
    (plane.originMm.z - ray.origin.z) * n.z;
  const t = num / denom;
  if (t <= 0) return null;
  const hitWorld: Vec3Mm = {
    x: ray.origin.x + ray.dir.x * t,
    y: ray.origin.y + ray.dir.y * t,
    z: ray.origin.z + ray.dir.z * t,
  };
  const pt2d = worldToFace2D(plane, hitWorld);
  if (bypassSnap) return pt2d;
  return {
    x: Math.round(pt2d.x * 2) / 2,
    y: Math.round(pt2d.y * 2) / 2,
  };
}
