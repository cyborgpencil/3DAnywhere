import { useEffect } from 'react';
import {
  isFeatureEnabled,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  getLoadedMoveFeature,
  loadMoveFeature,
  type MoveFeatureModule,
} from '../move/moveFeatureLoader';
import type { AppRuntime } from '../runtime';
import { computeSolidsAabbCenter } from './moveGizmoPivot';

function sortedKey(ids: readonly string[]): string {
  return [...ids].sort().join('\n');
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
  const out: string[] = [];
  for (const h of handles) {
    const fId = solids.find((s) => s.handleId === h)?.featureId;
    if (fId && !out.includes(fId)) out.push(fId);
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
  readonly pendingReselectRef: { current: readonly string[] | null };
  readonly editingFeatureId: string | null;
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setTargetHandleIds: (h: readonly string[]) => void;
  readonly setPivotMm: (p: Vec3Mm | null) => void;
  readonly resetTransient: () => void;
  readonly closeSession: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function usePendingReselectEffect(args: PersistentSyncArgs): void {
  const {
    open,
    solids,
    pendingReselectRef,
    editingFeatureId,
    setSelectedSolids,
    setTargetHandleIds,
    setPivotMm,
    targetFeatureIdsRef,
  } = args;
  useEffect(() => {
    const pending = pendingReselectRef.current;
    if (!pending || pending.length === 0) return;
    const matched = solids
      .filter((s) => s.featureId !== null && pending.includes(s.featureId))
      .map((s): ModelSelectionRef => ({ kind: 'body', handleId: s.handleId }));
    if (matched.length === 0) return;
    pendingReselectRef.current = null;
    const nextHandles = matched.map((m) => m.handleId);
    setSelectedSolids(() => matched);
    if (open && editingFeatureId === null) {
      targetFeatureIdsRef.current = featureIdsForHandles(nextHandles, solids);
      setTargetHandleIds(nextHandles);
      setPivotMm(computeSolidsAabbCenter(solids, nextHandles));
    }
  }, [
    editingFeatureId,
    open,
    pendingReselectRef,
    setPivotMm,
    setSelectedSolids,
    setTargetHandleIds,
    solids,
    targetFeatureIdsRef,
  ]);
}

function handleTargetSelectionSwitch(args: PersistentSyncArgs): void {
  const nextHandles = validSelectedHandles(args.selectedSolids, args.solids);
  if (sortedKey(nextHandles) === sortedKey(args.targetHandleIds)) return;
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
    args.pendingReselectRef.current = nextFeatureIds.length > 0 ? nextFeatureIds : null;
    autoApplyPrevious({
      runtime: args.runtime,
      prevHandles,
      prevSolids: args.solids,
      delta,
      rotation,
      scale,
      showToast: args.showToast,
    });
  }
  args.resetTransient();
  args.targetFeatureIdsRef.current = nextFeatureIds;
  args.setTargetHandleIds(nextHandles);
  args.setPivotMm(
    nextHandles.length > 0 ? computeSolidsAabbCenter(args.solids, nextHandles) : null,
  );
}

/**
 * Keeps the persistent Transform panel open across body selection changes: remaps handles across
 * kernel rebuilds and auto-applies pending edits on the previous body before retargeting.
 */
export function usePersistentTargetSync(args: PersistentSyncArgs): void {
  usePendingReselectEffect(args);
  useEffect(() => {
    if (!args.open) return;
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
    handleTargetSelectionSwitch(args);
  }, [args]);
}
