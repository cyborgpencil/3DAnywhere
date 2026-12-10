import { useEffect, useMemo, useState } from 'react';
import type { Feature, NodeId, RollbackTarget } from '@3da/core';
import type {
  FeatureRepickBannerProps,
  StatusPillEditContext,
  TimelineFeatureStatus,
} from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  computeEditRollback,
  computePreviewRollback,
  effectiveTimelineRollback,
  isFeatureBrokenReference,
  type EditPreviewMode,
} from './editContextRollback';

export type EditContextState = {
  readonly editPreviewMode: EditPreviewMode;
  readonly setEditPreviewMode: (mode: EditPreviewMode) => void;
  readonly effectiveRollback: RollbackTarget;
  readonly editContextPill: StatusPillEditContext | null;
  readonly featureRepickBanner: FeatureRepickBannerProps | null;
};

/**
 * Coordinates transient pre-feature rollback context and universal broken-reference
 * banner state while any timeline feature is open for editing (zero undo stack writes).
 */
export function useEditContextState(deps: {
  readonly runtime: AppRuntime;
  readonly features: readonly Feature[];
  readonly committedRollback: RollbackTarget;
  readonly editingFeatureId: NodeId | null;
  readonly featureStatuses?: Readonly<Record<string, TimelineFeatureStatus>> | undefined;
}): EditContextState {
  const { runtime, features, committedRollback, editingFeatureId, featureStatuses } = deps;
  const [editPreviewMode, setEditPreviewMode] = useState<EditPreviewMode>('pre-feature');

  useEffect(() => {
    setEditPreviewMode('pre-feature');
  }, [editingFeatureId]);

  const editRollback = useMemo(
    () => computeEditRollback(features, editingFeatureId, editPreviewMode),
    [editPreviewMode, editingFeatureId, features],
  );
  const previewRollback = useMemo(
    () => computePreviewRollback(features, editingFeatureId, editPreviewMode),
    [editPreviewMode, editingFeatureId, features],
  );

  useEffect(() => {
    runtime.model.rebuild.setEditContext(editRollback, previewRollback ?? null);
    return () => {
      runtime.model.rebuild.setEditContext(null, null);
    };
  }, [editRollback, previewRollback, runtime]);

  const editingFeature = useMemo(
    () => (editingFeatureId ? features.find((f) => f.id === editingFeatureId) : undefined),
    [editingFeatureId, features],
  );

  const editContextPill: StatusPillEditContext | null = useMemo(
    () =>
      editingFeature
        ? {
            featureName: editingFeature.name,
            mode: editPreviewMode,
            onChangeMode: setEditPreviewMode,
          }
        : null,
    [editPreviewMode, editingFeature],
  );

  const status = editingFeature ? featureStatuses?.[editingFeature.id] : undefined;
  const featureRepickBanner: FeatureRepickBannerProps | null = useMemo(() => {
    if (!editingFeature || !isFeatureBrokenReference(status)) return null;
    return {
      featureName: editingFeature.name,
      message: status?.message ?? 'Target reference is missing after upstream changes.',
      mode: editPreviewMode,
      onSwitchToPreFeature:
        editPreviewMode === 'full'
          ? () => {
              setEditPreviewMode('pre-feature');
            }
          : undefined,
    };
  }, [editPreviewMode, editingFeature, status]);

  return {
    editPreviewMode,
    setEditPreviewMode,
    effectiveRollback: effectiveTimelineRollback(committedRollback, editRollback),
    editContextPill,
    featureRepickBanner,
  };
}

/** Merges edit-context rollback & repick banner props into controller screen props. */
export function useWithEditContextScreenProps<
  T extends {
    readonly timeline?:
      | {
          readonly editingFeatureId?: NodeId | null | undefined;
          readonly featureStatuses?: Readonly<Record<string, TimelineFeatureStatus>> | undefined;
          readonly rollback: RollbackTarget;
        }
      | undefined;
  },
>(
  runtime: AppRuntime,
  features: readonly Feature[],
  committedRollback: RollbackTarget,
  baseScreen: T,
) {
  const editContext = useEditContextState({
    runtime,
    features,
    committedRollback,
    editingFeatureId: baseScreen.timeline?.editingFeatureId ?? null,
    featureStatuses: baseScreen.timeline?.featureStatuses,
  });
  return {
    ...baseScreen,
    ...(baseScreen.timeline
      ? { timeline: { ...baseScreen.timeline, rollback: editContext.effectiveRollback } }
      : {}),
    editContext: editContext.editContextPill,
    featureRepick: editContext.featureRepickBanner,
  };
}
