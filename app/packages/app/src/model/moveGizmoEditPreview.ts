import { useEffect, useRef } from 'react';
import {
  IDENTITY_SCALE,
  getComponentNode,
  inverseTransformPointTransform,
  isIdentityScale,
  isZeroVec3Deg,
  type Feature,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { AppRuntime } from '../runtime';
import { solidMatchesTargetId } from './importedBodyTransforms';
import { computeSolidsAabbCenter } from './moveGizmoPivot';

/** Replaces the edited MoveFeature inside a cloned feature array for live kernel preview. */
export function buildMovePreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId,
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  scale: Vec3 = IDENTITY_SCALE,
  pivotMm?: Vec3Mm | null,
): Feature[] {
  const hasRot = !isZeroVec3Deg(rotationDeg);
  const hasScale = !isIdentityScale(scale);
  return features.map((f) => {
    if (f.id !== editId || f.kind !== 'move') return f;
    const { id, kind, name, suppressed, targetKind, targetIds, sketchId } = f;
    return {
      id,
      kind,
      name,
      suppressed,
      targetKind,
      targetIds,
      ...(sketchId ? { sketchId } : {}),
      deltaMm: { ...deltaMm },
      ...(hasRot ? { rotationDeg: { ...rotationDeg } } : {}),
      ...(hasScale ? { scale: { ...scale } } : {}),
      ...(pivotMm ? { pivotMm: { ...pivotMm } } : {}),
    };
  });
}

/** Computes the target solid handles and pre-move pivot for reopening an existing solid MoveFeature. */
export function computeMoveEditBasePivot(
  solids: readonly WorldSolidMesh[],
  feature: MoveFeature,
  doc?: ProjectDocument,
): { readonly handles: string[]; readonly basePivotMm: Vec3Mm } {
  const direct = solids
    .filter((s) => solidMatchesTargetId(s, feature.targetIds))
    .map((s) => s.handleId);
  const handles =
    direct.length > 0 || !doc
      ? direct
      : (() => {
          const owned = new Set<string>();
          for (const inst of doc.parametricObjects ?? []) {
            if (inst.ownedFeatureIds.some((id) => feature.targetIds.includes(id))) {
              for (const id of inst.ownedFeatureIds) owned.add(id);
            }
          }
          return solids
            .filter((s) => s.featureId !== null && owned.has(s.featureId))
            .map((s) => s.handleId);
        })();
  const afterPivot = computeSolidsAabbCenter(solids, handles) ?? { x: 0, y: 0, z: 0 };
  const basePivotMm = feature.pivotMm
    ? inverseTransformPointTransform(
        afterPivot,
        feature.pivotMm,
        feature.deltaMm,
        feature.rotationDeg,
        feature.scale,
      )
    : {
        x: afterPivot.x - feature.deltaMm.x,
        y: afterPivot.y - feature.deltaMm.y,
        z: afterPivot.z - feature.deltaMm.z,
      };
  return { handles, basePivotMm };
}

/** True when the edited delta, rotation, scale, or pivot differs from the stored MoveFeature values. */
export function moveValuesDiffer(
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  origDelta: Vec3Mm,
  origRot: Vec3,
  scale: Vec3 = IDENTITY_SCALE,
  origScale: Vec3 = IDENTITY_SCALE,
  pivotMm?: Vec3Mm | null,
  origPivotMm?: Vec3Mm | null,
): boolean {
  const pA = pivotMm ?? null;
  const pB = origPivotMm ?? null;
  const pivotChanged =
    (pA === null) !== (pB === null) ||
    (pA !== null &&
      pB !== null &&
      (Math.abs(pA.x - pB.x) > 1e-6 ||
        Math.abs(pA.y - pB.y) > 1e-6 ||
        Math.abs(pA.z - pB.z) > 1e-6));
  return (
    pivotChanged ||
    Math.abs(deltaMm.x - origDelta.x) > 1e-6 ||
    Math.abs(deltaMm.y - origDelta.y) > 1e-6 ||
    Math.abs(deltaMm.z - origDelta.z) > 1e-6 ||
    Math.abs(rotationDeg.x - origRot.x) > 1e-6 ||
    Math.abs(rotationDeg.y - origRot.y) > 1e-6 ||
    Math.abs(rotationDeg.z - origRot.z) > 1e-6 ||
    Math.abs(scale.x - origScale.x) > 1e-6 ||
    Math.abs(scale.y - origScale.y) > 1e-6 ||
    Math.abs(scale.z - origScale.z) > 1e-6
  );
}

function clearEditPreview(
  runtime: AppRuntime,
  activeRef: { current: boolean },
  ownedStoreRef: { current: boolean },
): void {
  if (activeRef.current) {
    activeRef.current = false;
    runtime.model.rebuild.clearPreview();
  }
  if (ownedStoreRef.current) {
    ownedStoreRef.current = false;
    runtime.model.externalToolPreview.set(null);
  }
}

type MoveEditPreviewArgs = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly origDeltaMm: Vec3Mm;
  readonly origRotationDeg: Vec3;
  readonly origScale?: Vec3 | undefined;
  readonly origPivotMm?: Vec3Mm | null | undefined;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | null | undefined;
  readonly priorMeshes: readonly WorldSolidMesh[];
};

/** Drives live kernel rebuild preview + prior-pose ghost while editing a committed solid MoveFeature. */
export function useMoveEditPreview(args: MoveEditPreviewArgs): void {
  const {
    runtime,
    doc,
    open,
    editingFeatureId,
    deltaMm,
    rotationDeg,
    scale,
    pivotMm,
    priorMeshes,
  } = args;
  const activeRef = useRef(false);
  const ownedStoreRef = useRef(false);
  const changed =
    open &&
    editingFeatureId !== null &&
    moveValuesDiffer(
      deltaMm,
      rotationDeg,
      args.origDeltaMm,
      args.origRotationDeg,
      scale ?? IDENTITY_SCALE,
      args.origScale ?? IDENTITY_SCALE,
      pivotMm ?? null,
      args.origPivotMm ?? null,
    );

  useEffect(() => {
    const store = runtime.model.externalToolPreview;
    if (!open || editingFeatureId === null || !changed) {
      clearEditPreview(runtime, activeRef, ownedStoreRef);
      return;
    }
    const comp = getComponentNode(doc, doc.activeComponentId);
    const features = comp?.features ?? [];
    const previewFeatures = buildMovePreviewFeatureList(
      features,
      editingFeatureId,
      deltaMm,
      rotationDeg,
      scale,
      pivotMm,
    );
    const hasKernelGeometry = features.some((f) => f.kind !== 'move');
    activeRef.current = hasKernelGeometry;
    ownedStoreRef.current = true;
    store.set({
      editingFeatureId,
      tone: 'add',
      meshes: priorMeshes,
      overrideFeatures: previewFeatures,
    });
    if (hasKernelGeometry) {
      void runtime.model.rebuild.preview(previewFeatures, 'preview').catch(() => undefined);
    }
  }, [
    changed,
    deltaMm,
    doc,
    editingFeatureId,
    open,
    pivotMm,
    priorMeshes,
    rotationDeg,
    runtime,
    scale,
  ]);

  useEffect(
    () => () => {
      clearEditPreview(runtime, activeRef, ownedStoreRef);
    },
    [runtime],
  );
}
