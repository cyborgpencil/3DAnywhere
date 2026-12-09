import type { NodeId } from '@3da/core';
import type { SplitDraft } from '../../../features/split/src/manifest';
import type { SplitVolumesSummary } from '../../../features/split/src/index';
import type { SplitFeatureModule } from './splitFeatureLoader';
import {
  buildSplitPreviewFeatureList,
  EMPTY_SPLIT_VOLUMES,
  readSplitPreviewVolumes,
  SPLIT_MISS_MESSAGE,
  splitDraftMatchesFeature,
  splitMissesBody,
  splitPreviewSucceeded,
  splitToolIncomplete,
  type SplittableBody,
} from './splitSessionHelpers';
import type { SplitSessionDeps } from './useSplitSession';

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
