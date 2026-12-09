import type { Feature, NodeId, SplitFeature, SplitKeep } from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';
import {
  buildSplitToolFromDraft,
  type SplitDraft,
  type SplitVolumesSummary,
} from '../../../features/split/src/index';
import type { RebuildController } from '../model/rebuildController';
import type { SplitFeatureModule } from './splitFeatureLoader';
import {
  EMPTY_SPLIT_VOLUMES,
  SPLIT_MISS_MESSAGE,
  SPLIT_PREVIEW_ID,
  splitDraftMatchesFeature,
  splitMissesBody,
  splitToolIncomplete,
  type SplittableBody,
} from './splitSessionHelpers';
import type { SplitSessionDeps } from './useSplitSession';

/** Feature list for the live preview: the draft replaces the Split being re-edited, or is appended. */
export function buildSplitPreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId | null,
  draft: SplitDraft,
): Feature[] {
  const tool = buildSplitToolFromDraft(draft);
  if (!tool) return [...features];
  const preview: SplitFeature = {
    id: editId ?? SPLIT_PREVIEW_ID,
    name: 'Preview',
    suppressed: false,
    kind: 'split',
    bodyId: draft.bodyId,
    tool,
    keep: draft.keep,
  };
  if (editId === null) return [...features, preview];
  return features.map((f) => (f.id === editId ? { ...preview, name: f.name } : f));
}

/** The whole result (every kept piece) shows as the turquoise ghost while the plane crosses the body. */
export function splitToolPreviewTone(previewError: string | null): ToolPreviewTone | null {
  return previewError === null ? 'add' : null;
}

/** Reads the A and B volumes (and any miss error) from the last preview rebuild. */
export function readSplitPreviewVolumes(
  rebuild: Pick<RebuildController, 'getLastPreviewResult'>,
  keep: SplitKeep,
  resultFeatureId: NodeId,
): { readonly volumes: SplitVolumesSummary; readonly error: string | null } {
  const res = rebuild.getLastPreviewResult();
  if (!res) {
    return { volumes: EMPTY_SPLIT_VOLUMES, error: null };
  }
  if (res.status === 'rolled-back') {
    return { volumes: EMPTY_SPLIT_VOLUMES, error: res.error?.message ?? SPLIT_MISS_MESSAGE };
  }
  const shapeA = res.shapes.find((s) => s.featureId === `${resultFeatureId}.A`);
  const shapeB = res.shapes.find((s) => s.featureId === `${resultFeatureId}.B`);
  return {
    volumes: {
      a: keep === 'b' ? null : (shapeA?.volumeMm3 ?? null),
      b: keep === 'a' ? null : (shapeB?.volumeMm3 ?? null),
    },
    error: null,
  };
}

/** True when the Split preview produced volumes or rebuilt cleanly before a downstream feature consumed its output. */
export function splitPreviewSucceeded(
  rebuild: Pick<RebuildController, 'getLastPreviewResult'>,
  resultFeatureId: NodeId,
  parsed: { readonly volumes: SplitVolumesSummary; readonly error: string | null },
): boolean {
  if (parsed.error !== null) return false;
  if (parsed.volumes.a !== null || parsed.volumes.b !== null) return true;
  const res = rebuild.getLastPreviewResult();
  if (!res || res.status !== 'ok') return false;
  const rep = res.featureReports.find((r) => r.featureId === resultFeatureId);
  return Boolean(rep && !rep.skipped && rep.status === 'ok' && (rep.volumeMm3 ?? 0) > 0);
}

function commitSplitEdit(
  mod: SplitFeatureModule,
  deps: SplitSessionDeps,
  current: SplitDraft,
  editId: NodeId,
  clear: () => void,
): void {
  const stored = deps.features.find((f) => f.id === editId);
  if (stored?.kind !== 'split') {
    clear();
    return;
  }
  if (!splitDraftMatchesFeature(current, stored)) {
    if (!mod.applySplitEdit(deps.runtime.store, editId, current, deps.runtime.nextId)) {
      deps.showToast('Split could not be applied', 'warn');
      return;
    }
  }
  deps.onSelectFeature(editId);
  clear();
  deps.showToast('Split applied');
}

/** Commits either an edited Split or a new Split draft using the loaded Split feature module. */
export function commitSplitWithModule(
  mod: SplitFeatureModule,
  deps: SplitSessionDeps,
  current: SplitDraft,
  editId: NodeId | null,
  clear: () => void,
): void {
  if (editId !== null) {
    commitSplitEdit(mod, deps, current, editId, clear);
    return;
  }
  const applied = mod.applySplitDraft(deps.runtime.store, current, deps.runtime.nextId);
  if (applied === null) {
    deps.showToast('Split could not be applied', 'warn');
    return;
  }
  deps.onSelectFeature(applied.featureId);
  clear();
  deps.showToast('Split applied');
}

/** Runs live preview rebuild for the active Split draft and updates preview volumes/errors. */
export function dispatchSplitPreview(args: {
  readonly next: SplitDraft;
  readonly editId: NodeId | null;
  readonly seq: number;
  readonly seqRef: { current: number };
  readonly deps: SplitSessionDeps;
  readonly bodies: readonly SplittableBody[];
  readonly previewErrorRef: { current: string | null };
  readonly previewOkRef: { current: boolean };
  readonly previewPendingRef: { current: Promise<void> | null };
  readonly setPreviewVolumes: (v: SplitVolumesSummary) => void;
  readonly setPreviewError: (err: string | null) => void;
}): void {
  const { next, editId, seq, deps } = args;
  args.previewOkRef.current = false;
  const incomplete = splitToolIncomplete(next);
  if (incomplete || splitMissesBody(args.bodies, next, editId)) {
    const msg = incomplete ? null : SPLIT_MISS_MESSAGE;
    deps.rebuild.clearPreview();
    args.previewErrorRef.current = msg;
    args.setPreviewVolumes(EMPTY_SPLIT_VOLUMES);
    args.setPreviewError(msg);
    return;
  }
  args.previewErrorRef.current = null;
  args.setPreviewError(null);
  const list = buildSplitPreviewFeatureList(deps.features, editId, next);
  void deps.rebuild.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.rebuild
    .preview(list, 'preview')
    .then(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
      if (seq !== args.seqRef.current) return;
      const parsed = readSplitPreviewVolumes(deps.rebuild, next.keep, editId ?? 'preview-split');
      args.previewErrorRef.current = parsed.error;
      args.previewOkRef.current = splitPreviewSucceeded(
        deps.rebuild,
        editId ?? 'preview-split',
        parsed,
      );
      args.setPreviewVolumes(parsed.volumes);
      args.setPreviewError(parsed.error);
    })
    .catch(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
      if (seq === args.seqRef.current) args.setPreviewVolumes(EMPTY_SPLIT_VOLUMES);
    });
  args.previewPendingRef.current = pending;
}
