import {
  getComponentNode,
  isIdentityScale,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  transformPointTransform,
  type Feature,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type RollbackTarget,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { ImportedMesh } from '@3da/io';
import type { WorldSolidMesh, WorldSolidMeshData } from '@3da/render';
import type { ImportedBodyRecord } from '../files/importRegistry';

const SOLID_HANDLE_PREFIXES = ['mesh:', 'import:'] as const;

/** Strips a leading `mesh:` or `import:` handle prefix if present. */
export function stripSolidHandlePrefix(handleId: string): NodeId {
  for (const prefix of SOLID_HANDLE_PREFIXES) {
    if (handleId.startsWith(prefix)) {
      return handleId.slice(prefix.length);
    }
  }
  return handleId;
}

/**
 * Resolves the canonical stable target ID for a solid mesh:
 * - kernel feature solids -> `solid.featureId`
 * - imported mesh / STEP / IGES bodies -> `solid.bodyId` (or matched `record.bodyId`)
 * - fallback -> `stripSolidHandlePrefix(solid.handleId)`
 */
export function canonicalSolidTargetId(
  solid: Pick<WorldSolidMesh, 'handleId' | 'featureId' | 'bodyId'>,
  imported?: readonly ImportedBodyRecord[],
): NodeId {
  if (solid.featureId !== null) return solid.featureId;
  if (solid.bodyId !== undefined) return solid.bodyId;
  if (imported) {
    const match = imported.find(
      (record) => record.kernelHandleId === solid.handleId || record.bodyId === solid.handleId,
    );
    if (match) return match.bodyId;
  }
  return stripSolidHandlePrefix(solid.handleId);
}

/** True when `solid` matches any ID in `targetIds` (by featureId, bodyId, handleId, or stripped handleId). */
export function solidMatchesTargetId(
  solid: Pick<WorldSolidMesh, 'handleId' | 'featureId' | 'bodyId'>,
  targetIds: readonly NodeId[],
): boolean {
  if (solid.featureId !== null && targetIds.includes(solid.featureId)) return true;
  if (solid.bodyId !== undefined && targetIds.includes(solid.bodyId)) return true;
  if (targetIds.includes(solid.handleId)) return true;
  return targetIds.includes(stripSolidHandlePrefix(solid.handleId));
}

function sliceActiveTimelineFeatures(
  features: readonly Feature[],
  rollback: RollbackTarget | undefined,
): readonly Feature[] {
  if (!rollback || rollback.mode === 'end') return features;
  if (rollback.mode === 'start') return [];
  const idx = features.findIndex((f) => f.id === rollback.featureId);
  return idx >= 0 ? features.slice(0, idx + 1) : features;
}

/** Collects active (non-suppressed, pre-rollback) solid Move features targeting an imported body. */
export function collectActiveSolidMovesForBody(
  doc: ProjectDocument,
  bodyId: NodeId,
  handleId: string,
  overrideFeatures?: readonly Feature[],
): readonly MoveFeature[] {
  const comp = getComponentNode(doc, doc.activeComponentId);
  const features = overrideFeatures ?? comp?.features ?? [];
  if (features.length === 0) return [];
  const active = sliceActiveTimelineFeatures(features, comp?.rollback);
  const meshHandle = `mesh:${bodyId}`;
  const importHandle = `import:${bodyId}`;
  return active.filter(
    (f): f is MoveFeature =>
      f.kind === 'move' &&
      f.targetKind === 'solid' &&
      !f.suppressed &&
      (f.targetIds.includes(bodyId) ||
        f.targetIds.includes(handleId) ||
        f.targetIds.includes(meshHandle) ||
        f.targetIds.includes(importHandle)),
  );
}

function fmtNum(v: number): string {
  return Number.isFinite(v) ? v.toFixed(6) : '0';
}

function fmtVec3(v: Vec3 | undefined, fallback: number): string {
  if (!v) return `${String(fallback)},${String(fallback)},${String(fallback)}`;
  return `${fmtNum(v.x)},${fmtNum(v.y)},${fmtNum(v.z)}`;
}

/** Deterministic compact signature of ordered solid Move features. */
export function solidMovesSignature(moves: readonly MoveFeature[]): string {
  if (moves.length === 0) return '';
  return moves
    .map((m) => {
      const p = m.pivotMm
        ? `${fmtNum(m.pivotMm.x)},${fmtNum(m.pivotMm.y)},${fmtNum(m.pivotMm.z)}`
        : 'auto';
      return `${m.id}:${fmtVec3(m.deltaMm, 0)}|${fmtVec3(m.rotationDeg, 0)}|${fmtVec3(m.scale, 1)}|${p}`;
    })
    .join(';');
}

/** Computes the AABB center of a packed XYZ Float32Array (or origin if empty). */
export function computePositionsAabbCenter(positionsMm: Float32Array): Vec3Mm {
  if (positionsMm.length < 3) return { x: 0, y: 0, z: 0 };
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
  if (!Number.isFinite(minX)) return { x: 0, y: 0, z: 0 };
  return {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    z: (minZ + maxZ) * 0.5,
  };
}

function applyMoveToPointArray(
  arr: Float32Array,
  pivot: Vec3Mm,
  deltaMm: Vec3Mm,
  rotationDeg?: Vec3,
  scale?: Vec3,
): void {
  for (let i = 0; i + 2 < arr.length; i += 3) {
    const pt = transformPointTransform(
      { x: arr[i] ?? 0, y: arr[i + 1] ?? 0, z: arr[i + 2] ?? 0 },
      pivot,
      deltaMm,
      rotationDeg,
      scale,
    );
    arr[i] = pt.x;
    arr[i + 1] = pt.y;
    arr[i + 2] = pt.z;
  }
}

function applyMoveToNormalArray(normals: Float32Array, rotationDeg?: Vec3, scale?: Vec3): void {
  const hasScale = scale !== undefined && !isIdentityScale(scale);
  const hasRot = !isZeroVec3Deg(rotationDeg);
  if (!hasScale && !hasRot) return;
  const invX = hasScale && Math.abs(scale.x) > 1e-9 ? 1 / scale.x : 1;
  const invY = hasScale && Math.abs(scale.y) > 1e-9 ? 1 / scale.y : 1;
  const invZ = hasScale && Math.abs(scale.z) > 1e-9 ? 1 / scale.z : 1;
  for (let i = 0; i + 2 < normals.length; i += 3) {
    let n: Vec3 = {
      x: (normals[i] ?? 0) * invX,
      y: (normals[i + 1] ?? 0) * invY,
      z: (normals[i + 2] ?? 0) * invZ,
    };
    if (hasRot && rotationDeg) {
      n = rotateVec3EulerDeg(n, rotationDeg);
    }
    const len = Math.hypot(n.x, n.y, n.z);
    if (len > 1e-12) {
      normals[i] = n.x / len;
      normals[i + 1] = n.y / len;
      normals[i + 2] = n.z / len;
    }
  }
}

/** Applies ordered solid Move transforms to a packed XYZ positions array (returning a copy when non-empty). */
export function applySolidMovesToPositions(
  positionsMm: Float32Array,
  moves: readonly MoveFeature[],
): Float32Array {
  if (moves.length === 0) return positionsMm;
  const cur = new Float32Array(positionsMm);
  for (const move of moves) {
    const pivot = move.pivotMm ?? computePositionsAabbCenter(cur);
    applyMoveToPointArray(cur, pivot, move.deltaMm, move.rotationDeg, move.scale);
  }
  return cur;
}

const meshTransformCache = new WeakMap<
  WorldSolidMeshData,
  { readonly version: string; readonly data: WorldSolidMeshData }
>();

/**
 * Applies ordered solid Move transforms to a `WorldSolidMeshData` and stamps a deterministic
 * `meshVersion` so the retained renderer updates in place when moves change and skips work on
 * hover/camera ticks via WeakMap caching.
 */
export function applySolidMovesToMeshData(
  base: WorldSolidMeshData,
  moves: readonly MoveFeature[],
  baseVersionKey: string,
): WorldSolidMeshData {
  const sig = solidMovesSignature(moves);
  const nextVersion = sig ? `${baseVersionKey}@mv:${sig}` : baseVersionKey;
  if (moves.length === 0) {
    return base.meshVersion === nextVersion ? base : { ...base, meshVersion: nextVersion };
  }
  const cached = meshTransformCache.get(base);
  if (cached && cached.version === nextVersion) {
    return cached.data;
  }
  const positionsMm = new Float32Array(base.positionsMm);
  const normals = new Float32Array(base.normals);
  const edgePositionsMm =
    base.edgePositionsMm && base.edgePositionsMm.length > 0
      ? new Float32Array(base.edgePositionsMm)
      : undefined;
  const faceCentersMm =
    base.faceCentersMm && base.faceCentersMm.length > 0
      ? new Float32Array(base.faceCentersMm)
      : undefined;
  for (const move of moves) {
    const pivot = move.pivotMm ?? computePositionsAabbCenter(positionsMm);
    applyMoveToPointArray(positionsMm, pivot, move.deltaMm, move.rotationDeg, move.scale);
    if (edgePositionsMm) {
      applyMoveToPointArray(edgePositionsMm, pivot, move.deltaMm, move.rotationDeg, move.scale);
    }
    if (faceCentersMm) {
      applyMoveToPointArray(faceCentersMm, pivot, move.deltaMm, move.rotationDeg, move.scale);
    }
    applyMoveToNormalArray(normals, move.rotationDeg, move.scale);
  }
  const transformed: WorldSolidMeshData = {
    ...base,
    meshVersion: nextVersion,
    positionsMm,
    normals,
    ...(edgePositionsMm ? { edgePositionsMm } : {}),
    ...(faceCentersMm ? { faceCentersMm } : {}),
  };
  meshTransformCache.set(base, { version: nextVersion, data: transformed });
  return transformed;
}

/** Applies ordered solid Move transforms to an `ImportedMesh` for export. */
export function applySolidMovesToImportedMesh(
  mesh: ImportedMesh,
  moves: readonly MoveFeature[],
): ImportedMesh {
  if (moves.length === 0) return mesh;
  return { ...mesh, positionsMm: applySolidMovesToPositions(mesh.positionsMm, moves) };
}
