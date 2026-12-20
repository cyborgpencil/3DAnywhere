import { addFeatureCommand, type Command, type MoveFeature, type NodeId } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type {
  AlignComputeResult,
  AlignEntityRef,
  AlignMode,
  AlignOptions,
} from '../../../features/alignment-tools/src/types';
import { getImportedBodies } from '../files/importRegistry';
import { stripSolidHandlePrefix } from '../model/importedBodyTransforms';
import { loadMoveFeature } from '../move/moveFeatureLoader';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import type { AlignFeatureModule } from './alignFeatureLoader';

function buildMultiBodyPreviewMesh(
  mesh: WorldSolidMesh['mesh'],
  deltaMm: { readonly x: number; readonly y: number; readonly z: number },
): WorldSolidMesh['mesh'] {
  const src = mesh.positionsMm;
  const shifted = new Float32Array(src.length);
  for (let i = 0; i + 2 < src.length; i += 3) {
    shifted[i] = (src[i] ?? 0) + deltaMm.x;
    shifted[i + 1] = (src[i + 1] ?? 0) + deltaMm.y;
    shifted[i + 2] = (src[i + 2] ?? 0) + deltaMm.z;
  }
  return { ...mesh, positionsMm: shifted };
}

export function resolvePreselection(
  mod: AlignFeatureModule,
  modelUi: ModelWorkspace,
  runtime: AppRuntime,
): {
  readonly from: AlignEntityRef | null;
  readonly to: AlignEntityRef | null;
  readonly extraMoving: readonly AlignEntityRef[];
  readonly pickingSlot: 'from' | 'to' | null;
} {
  const doc = runtime.store.getDocument();
  const extracted: AlignEntityRef[] = [];
  for (const sel of modelUi.selectedSolids) {
    const solid = modelUi.solids.find((s) => s.handleId === sel.handleId);
    if (!solid) continue;
    const entity = mod.extractAlignEntityFromSolid(sel, solid, doc, modelUi.lastRebuild ?? null);
    if (entity) extracted.push(entity);
  }
  if (extracted.length === 0) {
    return { from: null, to: null, extraMoving: [], pickingSlot: 'from' };
  }
  if (extracted.length === 1) {
    return { from: extracted[0] ?? null, to: null, extraMoving: [], pickingSlot: 'to' };
  }
  const first = extracted[0];
  const target = extracted[extracted.length - 1];
  if (!first || !target) {
    return { from: null, to: null, extraMoving: [], pickingSlot: 'from' };
  }
  if (mod.isSameBodyEntity(first, target)) {
    const altTarget = extracted.find((item) => !mod.isSameBodyEntity(item, first));
    if (!altTarget) {
      return { from: first, to: null, extraMoving: [], pickingSlot: 'to' };
    }
    return { from: first, to: altTarget, extraMoving: [], pickingSlot: null };
  }
  const extraMoving =
    first.kind === 'body' && target.kind === 'body'
      ? extracted
          .slice(1, -1)
          .filter(
            (item) =>
              item.kind === 'body' &&
              !mod.isSameBodyEntity(item, target) &&
              !mod.isSameBodyEntity(item, first),
          )
      : [];
  return { from: first, to: target, extraMoving, pickingSlot: null };
}

function nextMoveFeatureNum(doc: ReturnType<AppRuntime['store']['getDocument']>): number {
  const comp = doc.nodes[doc.activeComponentId];
  const count =
    comp?.kind === 'component' ? comp.features.filter((f) => f.kind === 'move').length : 0;
  return count + 1;
}

export function syncAlignExternalPreview(deps: {
  readonly open: boolean;
  readonly mod: AlignFeatureModule | null;
  readonly result: AlignComputeResult;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMoving: readonly AlignEntityRef[];
  readonly mode: AlignMode | null;
  readonly options: AlignOptions;
  readonly solids: readonly WorldSolidMesh[];
  readonly runtime: AppRuntime;
  readonly ownsPreviewRef: { current: boolean };
}): void {
  const {
    open,
    mod,
    result,
    fromRef,
    toRef,
    extraMoving,
    mode,
    options,
    solids,
    runtime,
    ownsPreviewRef,
  } = deps;
  if (!open || !mod || !result.ok || !fromRef || !toRef) {
    if (ownsPreviewRef.current) {
      ownsPreviewRef.current = false;
      runtime.model.externalToolPreview.set(null);
    }
    return;
  }
  const primarySolid = solids.find((s) => s.handleId === fromRef.handleId);
  if (!primarySolid) return;
  ownsPreviewRef.current = true;
  if (mode === 'body-to-body' && extraMoving.length > 0) {
    const steps = mod.computeMultiBodyAlignmentTransforms(
      [fromRef, ...extraMoving],
      toRef,
      options,
    );
    const meshes = steps
      .map((step) => {
        const solid = solids.find((s) => s.handleId === step.entity.handleId);
        return solid ? { mesh: buildMultiBodyPreviewMesh(solid.mesh, step.result.deltaMm) } : null;
      })
      .filter((item): item is { readonly mesh: WorldSolidMesh['mesh'] } => item !== null);
    runtime.model.externalToolPreview.set({ editingFeatureId: null, tone: 'add', meshes });
    return;
  }
  runtime.model.externalToolPreview.set({
    editingFeatureId: null,
    tone: 'add',
    meshes: [{ mesh: primarySolid.mesh }],
    offsetMm: result.deltaMm,
    rotationDeg: result.rotationDeg,
    pivotMm: result.pivotMm,
  });
}

function resolveAlignTargetId(ref: AlignEntityRef): NodeId {
  if (ref.bodyFeatureId !== null) return ref.bodyFeatureId;
  const imported = getImportedBodies().find(
    (record) => record.kernelHandleId === ref.handleId || record.bodyId === ref.handleId,
  );
  if (imported) return imported.bodyId;
  return stripSolidHandlePrefix(ref.handleId);
}

export function commitAlignTransforms(deps: {
  readonly mod: AlignFeatureModule;
  readonly mode: AlignMode | null;
  readonly fromRef: AlignEntityRef;
  readonly toRef: AlignEntityRef;
  readonly extraMoving: readonly AlignEntityRef[];
  readonly options: AlignOptions;
  readonly result: AlignComputeResult & { readonly ok: true };
  readonly runtime: AppRuntime;
  readonly onDone: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): void {
  const { mod, mode, fromRef, toRef, extraMoving, options, result, runtime, onDone, showToast } =
    deps;
  void loadMoveFeature().then((moveMod) => {
    const targetId = resolveAlignTargetId(fromRef);
    if (mode === 'body-to-body' && extraMoving.length > 0) {
      const steps = mod.computeMultiBodyAlignmentTransforms(
        [fromRef, ...extraMoving],
        toRef,
        options,
      );
      const doc = runtime.store.getDocument();
      let nextNum = nextMoveFeatureNum(doc);
      const commands: Command[] = [];
      for (const step of steps) {
        const id = resolveAlignTargetId(step.entity);
        const feat: MoveFeature = {
          id: runtime.nextId(),
          kind: 'move',
          name: `Move ${String(nextNum)} · Align ${step.entity.bodyLabel}`,
          suppressed: false,
          targetKind: 'solid',
          targetIds: [id],
          deltaMm: step.result.deltaMm,
        };
        nextNum += 1;
        commands.push(addFeatureCommand(doc.activeComponentId, feat));
      }
      runtime.store.dispatchBatch('Align bodies', commands);
    } else {
      const moveRes = moveMod.applyMoveDelta(
        { solids: [targetId], sketches: [], planes: [], entities: null },
        result.deltaMm,
        { store: runtime.store, nextId: runtime.nextId, solver: runtime.solver },
        result.rotationDeg
          ? { rotationDeg: result.rotationDeg, pivotMm: result.pivotMm }
          : undefined,
      );
      if (!moveRes.ok) {
        showToast(moveRes.message, 'warn');
        return;
      }
    }
    onDone();
    showToast(result.summary);
  });
}
