import { useEffect, useRef } from 'react';
import {
  isFeatureEnabled,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  getLoadedMoveFeature,
  loadMoveFeature,
  type MoveFeatureModule,
} from '../move/moveFeatureLoader';
import type { AppRuntime } from '../runtime';
import { getImportedBodies } from '../files/importRegistry';
import { canonicalSolidTargetId, solidMatchesTargetId } from './importedBodyTransforms';
import { resolveCommitPivotMm } from './moveGizmoEdit';
import { computeSelectionCenterMm } from './moveGizmoPivot';
import type { CustomOriginPoint } from './useMoveSessionState';

function sortedKey(ids: readonly string[]): string {
  return [...ids].sort().join('\n');
}

function selectionSignature(
  selected: readonly ModelSelectionRef[],
  solids: readonly WorldSolidMesh[],
): string {
  const valid = new Set(solids.map((s) => s.handleId));
  return selected
    .filter((item) => valid.has(item.handleId))
    .map(
      (item) =>
        `${item.kind}:${item.handleId}:${String(item.faceId ?? '')}:${String(item.edgeId ?? '')}:${String(item.vertexId ?? '')}`,
    )
    .sort()
    .join('\n');
}

function validSelectedHandles(
  selectedSolids: readonly ModelSelectionRef[],
  solids: readonly WorldSolidMesh[],
): string[] {
  const valid = new Set(solids.map((s) => s.handleId));
  return Array.from(
    new Set(selectedSolids.map((item) => item.handleId).filter((id) => valid.has(id))),
  );
}

function featureIdsForHandles(
  handles: readonly string[],
  solids: readonly WorldSolidMesh[],
): string[] {
  const imported = getImportedBodies();
  const out: string[] = [];
  for (const h of handles) {
    const solid = solids.find((s) => s.handleId === h);
    if (!solid) continue;
    const id = canonicalSolidTargetId(solid, imported);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function commitAutoApply(
  mod: MoveFeatureModule,
  args: {
    readonly runtime: AppRuntime;
    readonly prevHandles: readonly string[];
    readonly prevSolids: readonly WorldSolidMesh[];
    readonly delta: Vec3Mm;
    readonly rotation: Vec3;
    readonly scale: Vec3;
    readonly pivotMm: Vec3Mm | null;
    readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  },
): void {
  const targetRefs: ModelSelectionRef[] = args.prevHandles.map((handleId) => ({
    kind: 'body',
    handleId,
  }));
  const ok = mod.applyGizmoMoveDelta(
    {
      solids: targetRefs,
      solidMeshes: args.prevSolids,
      store: args.runtime.store,
      solver: args.runtime.solver,
      nextId: args.runtime.nextId,
    },
    args.delta,
    args.rotation,
    args.scale,
    args.pivotMm,
  );
  if (ok) args.showToast('Transform applied');
}

function autoApplyPrevious(args: {
  readonly runtime: AppRuntime;
  readonly prevHandles: readonly string[];
  readonly prevSolids: readonly WorldSolidMesh[];
  readonly delta: Vec3Mm;
  readonly rotation: Vec3;
  readonly scale: Vec3;
  readonly pivotMm: Vec3Mm | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): void {
  if (args.prevHandles.length === 0) return;
  if (
    !isIdentityScale(args.scale) &&
    !isUniformScale(args.scale) &&
    !isFeatureEnabled('nonUniformBrepScale')
  ) {
    args.showToast('Reset non-uniform preview — enable Uniform to apply', 'warn');
    return;
  }
  const loaded = getLoadedMoveFeature();
  if (loaded) {
    commitAutoApply(loaded, args);
    return;
  }
  void loadMoveFeature().then(
    (mod) => {
      commitAutoApply(mod, args);
    },
    () => undefined,
  );
}

type PersistentSyncArgs = {
  readonly open: boolean;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly targetHandleIds: readonly string[];
  readonly targetFeatureIdsRef: { current: readonly string[] };
  readonly deltaRef: { current: Vec3Mm };
  readonly rotationRef: { current: Vec3 };
  readonly scaleRef: { current: Vec3 };
  readonly customOriginRef: { current: CustomOriginPoint | null };
  readonly defaultPivotRef: { current: Vec3Mm | null };
  readonly pendingReselectRef: { current: readonly string[] | null };
  readonly pendingReselectAfterResultRef: { current: RebuildResult | null };
  readonly editingFeatureId: string | null;
  readonly selectedPivot: Vec3Mm | null;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setTargetHandleIds: (h: readonly string[]) => void;
  readonly setPivotMm: (p: Vec3Mm | null) => void;
  readonly setDefaultPivotSync: (p: Vec3Mm | null) => void;
  readonly setCustomOriginSync: (o: CustomOriginPoint | null) => void;
  readonly resetTransient: () => void;
  readonly closeSession: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function matchPendingReselectSolids(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  pending: readonly string[],
): ModelSelectionRef[] {
  const direct = solids.filter((s) => solidMatchesTargetId(s, pending));
  if (direct.length > 0) {
    return direct.map((s): ModelSelectionRef => ({ kind: 'body', handleId: s.handleId }));
  }
  const ownedIds = new Set<string>();
  for (const inst of doc.parametricObjects ?? []) {
    if (inst.ownedFeatureIds.some((id) => pending.includes(id))) {
      for (const id of inst.ownedFeatureIds) ownedIds.add(id);
    }
  }
  if (ownedIds.size === 0) return [];
  return solids
    .filter((s) => s.featureId !== null && ownedIds.has(s.featureId))
    .map((s): ModelSelectionRef => ({ kind: 'body', handleId: s.handleId }));
}

function usePendingReselectEffect(args: PersistentSyncArgs): void {
  const {
    open,
    runtime,
    doc,
    solids,
    pendingReselectRef,
    pendingReselectAfterResultRef,
    editingFeatureId,
    setSelectedSolids,
    setTargetHandleIds,
    setPivotMm,
    setDefaultPivotSync,
    setCustomOriginSync,
    targetFeatureIdsRef,
  } = args;
  useEffect(() => {
    const pending = pendingReselectRef.current;
    if (!pending || pending.length === 0) return;
    if (
      pendingReselectAfterResultRef.current !== null &&
      runtime.model.rebuild.getLastResult() === pendingReselectAfterResultRef.current
    ) {
      return;
    }
    const matched = matchPendingReselectSolids(doc, solids, pending);
    if (matched.length === 0) return;
    pendingReselectRef.current = null;
    pendingReselectAfterResultRef.current = null;
    const nextHandles = matched.map((m) => m.handleId);
    setSelectedSolids(() => matched);
    if (open && editingFeatureId === null) {
      targetFeatureIdsRef.current = featureIdsForHandles(nextHandles, solids);
      setTargetHandleIds(nextHandles);
      const center = computeSelectionCenterMm(solids, matched);
      setCustomOriginSync(null);
      setDefaultPivotSync(center);
      setPivotMm(center);
    }
  }, [
    doc,
    editingFeatureId,
    open,
    pendingReselectAfterResultRef,
    pendingReselectRef,
    runtime,
    setCustomOriginSync,
    setDefaultPivotSync,
    setPivotMm,
    setSelectedSolids,
    setTargetHandleIds,
    solids,
    targetFeatureIdsRef,
  ]);
}

function handleTargetSelectionSwitch(
  args: PersistentSyncArgs,
  lastSigRef: { current: string | null },
  lastSelectedRef: { current: readonly ModelSelectionRef[] },
): void {
  const nextHandles = validSelectedHandles(args.selectedSolids, args.solids);
  const nextSig = selectionSignature(args.selectedSolids, args.solids);
  const handlesSame = sortedKey(nextHandles) === sortedKey(args.targetHandleIds);
  if (lastSigRef.current === null) {
    lastSigRef.current = nextSig;
    lastSelectedRef.current = args.selectedSolids;
    if (handlesSame) return;
  } else if (handlesSame && nextSig === lastSigRef.current) {
    return;
  }
  const prevSelected = lastSelectedRef.current;
  lastSigRef.current = nextSig;
  lastSelectedRef.current = args.selectedSolids;
  const prevHandles = args.targetHandleIds.filter((id) =>
    args.solids.some((s) => s.handleId === id),
  );
  const delta = args.deltaRef.current;
  const rotation = args.rotationRef.current;
  const scale = args.scaleRef.current;
  const hasPendingTransform =
    Math.hypot(delta.x, delta.y, delta.z) > 1e-6 ||
    !isZeroVec3Deg(rotation) ||
    !isIdentityScale(scale);
  const nextFeatureIds = featureIdsForHandles(nextHandles, args.solids);
  if (hasPendingTransform && prevHandles.length > 0) {
    const commitPivotMm = resolveCommitPivotMm({
      customPivotMm: args.customOriginRef.current?.pointMm ?? null,
      defaultPivotMm: args.defaultPivotRef.current,
      selectedSolids: prevSelected,
      targetHandleIds: prevHandles,
    });
    args.pendingReselectAfterResultRef.current = args.runtime.model.rebuild.getLastResult();
    args.pendingReselectRef.current = nextFeatureIds.length > 0 ? nextFeatureIds : null;
    autoApplyPrevious({
      runtime: args.runtime,
      prevHandles,
      prevSolids: args.solids,
      delta,
      rotation,
      scale,
      pivotMm: commitPivotMm,
      showToast: args.showToast,
    });
  }
  args.resetTransient();
  args.setCustomOriginSync(null);
  args.targetFeatureIdsRef.current = nextFeatureIds;
  args.setTargetHandleIds(nextHandles);
  const nextCenter =
    nextHandles.length > 0
      ? (args.selectedPivot ?? computeSelectionCenterMm(args.solids, args.selectedSolids))
      : null;
  args.setDefaultPivotSync(nextCenter);
  args.setPivotMm(nextCenter);
}

/**
 * Keeps the persistent Transform panel open across body selection changes: remaps handles across
 * kernel rebuilds and auto-applies pending edits on the previous body before retargeting.
 */
export function usePersistentTargetSync(args: PersistentSyncArgs): void {
  const lastSigRef = useRef<string | null>(null);
  const lastSelectedRef = useRef<readonly ModelSelectionRef[]>(args.selectedSolids);
  usePendingReselectEffect(args);
  useEffect(() => {
    if (!args.open) {
      lastSigRef.current = null;
      lastSelectedRef.current = args.selectedSolids;
      return;
    }
    if (args.doc.activeSketchId !== null) {
      args.closeSession();
      return;
    }
    if (args.editingFeatureId !== null) {
      const comp = args.doc.nodes[args.doc.activeComponentId];
      const exists =
        comp?.kind === 'component' && comp.features.some((f) => f.id === args.editingFeatureId);
      if (!exists) args.closeSession();
      return;
    }
    if (args.pendingReselectRef.current && args.pendingReselectRef.current.length > 0) return;
    handleTargetSelectionSwitch(args, lastSigRef, lastSelectedRef);
  }, [args]);
}
