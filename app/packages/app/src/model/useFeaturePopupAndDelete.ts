import { useCallback, useRef, useState } from 'react';
import type { ConfirmFileDialogProps, FeatureActionPopupProps } from '@3da/ui';
import type {
  FeaturePopupControllerContext,
  OpenFeatureMenuState,
  PendingFeatureDeleteState,
} from './featurePopup/featurePopupController';
import {
  getLoadedFeaturePopupChunk,
  loadFeaturePopupChunk,
  type FeaturePopupChunkModule,
} from './featurePopup/featurePopupLoader';

export type UseFeaturePopupAndDeleteArgs = FeaturePopupControllerContext;

const EMPTY_DELETE_PROMPT: ConfirmFileDialogProps = {
  visible: false,
  testId: 'delete-feature-confirm-dialog',
  title: '',
  body: '',
  confirmLabel: 'Delete',
  confirmTestId: 'delete-feature-confirm-btn',
  onConfirm: () => undefined,
  onCancel: () => undefined,
};

function runWithPopupChunk(fn: (mod: FeaturePopupChunkModule) => void): void {
  const loaded = getLoadedFeaturePopupChunk();
  if (loaded) {
    fn(loaded);
    return;
  }
  void loadFeaturePopupChunk().then(fn);
}

/**
 * Thin eager wrapper that loads feature popup/delete orchestration lazily on first hold,
 * right-click, `...`, or delete trigger so the entry bundle stays minimal.
 */
export function useFeaturePopupAndDelete(args: UseFeaturePopupAndDeleteArgs) {
  const [menu, setMenu] = useState<OpenFeatureMenuState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingFeatureDeleteState | null>(null);
  const [, setChunkReadyTick] = useState(0);
  const ctxRef = useRef(args);
  ctxRef.current = args;

  const closeMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const requestDeleteFeature = useCallback((featureId: string) => {
    setMenu(null);
    runWithPopupChunk((mod) => {
      mod.requestDeleteFeatureAction(ctxRef.current, featureId, setPendingDelete);
    });
  }, []);

  const requestDeleteParametric = useCallback((instanceId: string) => {
    setMenu(null);
    runWithPopupChunk((mod) => {
      mod.requestDeleteParametricAction(ctxRef.current, instanceId, setPendingDelete);
    });
  }, []);

  const deleteSelectedFeature = useCallback((): boolean => {
    const selectedId = ctxRef.current.timeline.selectedFeatureId;
    if (!selectedId) return false;
    const latestDoc = ctxRef.current.runtime.store.getDocument();
    const comp = latestDoc.nodes[latestDoc.activeComponentId];
    if (comp?.kind !== 'component' || !comp.features.some((f) => f.id === selectedId)) return false;
    requestDeleteFeature(selectedId);
    return true;
  }, [requestDeleteFeature]);

  const warmAndOpen = (next: OpenFeatureMenuState): void => {
    if (getLoadedFeaturePopupChunk() === null) {
      void loadFeaturePopupChunk().then(() => {
        setChunkReadyTick((t) => t + 1);
      });
    }
    setMenu(next);
  };

  const chunk = getLoadedFeaturePopupChunk();
  const featurePopup: FeatureActionPopupProps | undefined = chunk
    ? chunk.buildPopupFromMenu({
        menu,
        ctx: args,
        onRequestDeleteFeature: requestDeleteFeature,
        onRequestDeleteParametric: requestDeleteParametric,
        onClose: closeMenu,
      })
    : undefined;

  const deleteFeaturePrompt: ConfirmFileDialogProps =
    pendingDelete && chunk
      ? chunk.buildDeleteFeaturePrompt(pendingDelete, args, () => {
          setPendingDelete(null);
        })
      : EMPTY_DELETE_PROMPT;

  return {
    openFeatureMenu: (
      featureId: string,
      anchorRect: OpenFeatureMenuState['anchorRect'],
      preferredSide: OpenFeatureMenuState['preferredSide'],
      coarse: boolean,
    ) => {
      warmAndOpen({ kind: 'feature', featureId, anchorRect, preferredSide, coarse });
    },
    openParametricMenu: (
      instanceId: string,
      anchorRect: OpenFeatureMenuState['anchorRect'],
      preferredSide: OpenFeatureMenuState['preferredSide'],
      coarse: boolean,
    ) => {
      warmAndOpen({ kind: 'parametric', instanceId, anchorRect, preferredSide, coarse });
    },
    requestDeleteFeature,
    deleteSelectedFeature,
    featurePopup,
    deleteFeaturePrompt,
  };
}
