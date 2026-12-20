/**
 * Gizmo → Move command bridge (merge). The 3D Move gizmo resolves its selected solid meshes
 * to shape feature ids and commits through the shared `applyMoveDelta` from features/move (one
 * undo step, one Move row on the Features timeline). It replaced the gizmo branch's solids-only
 * placeholder.
 */
import {
  isIdentityScale,
  isZeroVec3Deg,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SketchSolver } from '@3da/sketch';
import { getImportedBodies, type ImportedBodyRecord } from '../files/importRegistry';
import { canonicalSolidTargetId } from './importedBodyTransforms';
import { applyMoveDelta as applySharedMoveDelta } from '../../../features/move/src/index';

export type MoveSelection = {
  readonly solids: readonly ModelSelectionRef[];
  readonly solidMeshes: readonly WorldSolidMesh[];
  readonly store: DocumentStore;
  readonly solver: SketchSolver;
  readonly nextId: IdGenerator;
};

export function resolveSolidTargetIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly WorldSolidMesh[],
  imported?: readonly ImportedBodyRecord[],
): NodeId[] {
  const records = imported ?? getImportedBodies();
  const ids = new Set<NodeId>();
  for (const item of selected) {
    const solid = meshes.find((mesh) => mesh.handleId === item.handleId);
    if (solid) {
      ids.add(canonicalSolidTargetId(solid, records));
    }
  }
  return [...ids];
}

export type MoveCommitResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/** Commits the gizmo delta, optional Euler rotation, optional scale, and optional custom pivot with status. */
export function applyMoveDeltaResult(
  selection: MoveSelection,
  delta: Vec3Mm,
  rotationDeg?: Vec3,
  scale?: Vec3,
  pivotMm?: Vec3Mm | null,
): MoveCommitResult {
  if (
    Math.hypot(delta.x, delta.y, delta.z) < 1e-6 &&
    isZeroVec3Deg(rotationDeg) &&
    isIdentityScale(scale)
  ) {
    return { ok: false, message: 'Enter a transform value first.' };
  }
  const solids = resolveSolidTargetIds(selection.solids, selection.solidMeshes);
  if (solids.length === 0) {
    return { ok: false, message: 'Select a solid to move.' };
  }
  const hasRot = !isZeroVec3Deg(rotationDeg);
  const hasScale = scale !== undefined && !isIdentityScale(scale);
  const hasPivot = pivotMm !== undefined && pivotMm !== null;
  const result = applySharedMoveDelta(
    { solids, sketches: [], planes: [], entities: null },
    { x: delta.x, y: delta.y, z: delta.z },
    { store: selection.store, solver: selection.solver, nextId: selection.nextId },
    hasRot || hasScale || hasPivot
      ? {
          ...(hasRot ? { rotationDeg } : {}),
          ...(hasScale ? { scale } : {}),
          ...(hasPivot ? { pivotMm } : {}),
        }
      : undefined,
  );
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

/** Commits the gizmo delta, optional Euler rotation, optional scale, and optional custom pivot; false when nothing changed. */
export function applyMoveDelta(
  selection: MoveSelection,
  delta: Vec3Mm,
  rotationDeg?: Vec3,
  scale?: Vec3,
  pivotMm?: Vec3Mm | null,
): boolean {
  return applyMoveDeltaResult(selection, delta, rotationDeg, scale, pivotMm).ok;
}
