import { useRef } from 'react';
import type { CameraState } from '@3da/core';
import { resolveUiMode, useSplitControllerFor } from '../split/splitControllerHelpers';
import type { SplitSession } from '../split/useSplitSession';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import { usePatternFor } from './patternWiring';
import type { PatternSession } from './usePatternSession';

/** Linear pattern wiring for the app controller. */
export function usePatternControllerFor(
  runtime: AppRuntime,
  doc: Parameters<typeof usePatternFor>[0]['doc'],
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancelSplit: () => boolean,
  cancelMoveRef: { readonly current: () => boolean },
): PatternSession {
  return usePatternFor({
    runtime,
    doc,
    modelUi,
    outliner,
    showToast,
    startKernel: () => {
      void runtime.model.kernelHandle.init();
    },
    onBeforeOpen: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      runtime.toolManager.deactivate({ force: 'discard' });
      modelUi.cancelExtrude();
      modelUi.cancelRevolve();
      modelUi.booleanSession.cancelBoolean();
      modelUi.hole.cancelDraft();
      modelUi.fillet.cancelDraft();
      cancelSplit();
      modelUi.moveGizmo.cancelMove();
      cancelMoveRef.current();
    },
  });
}

/** Instantiates Split + Linear pattern sessions with mutual cancellation and resolves UI mode. */
export function useSplitAndPatternFor(
  runtime: AppRuntime,
  doc: Parameters<typeof usePatternFor>[0]['doc'],
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancelMoveRef: { readonly current: () => boolean },
  camera?: CameraState,
  viewport?: { readonly width: number; readonly height: number },
): {
  readonly split: SplitSession;
  readonly pattern: PatternSession;
  readonly uiMode: 'sketch' | 'part';
} {
  const cancelPatternRef = useRef<() => boolean>(() => false);
  const split = useSplitControllerFor(
    runtime,
    doc,
    modelUi,
    outliner,
    showToast,
    cancelMoveRef,
    cancelPatternRef,
    camera,
    viewport,
  );
  const pattern = usePatternControllerFor(
    runtime,
    doc,
    modelUi,
    outliner,
    showToast,
    split.cancelSplit,
    cancelMoveRef,
  );
  cancelPatternRef.current = pattern.cancelPattern;
  const uiMode = resolveUiMode(doc.activeSketchId, modelUi, split, pattern);
  return { split, pattern, uiMode };
}
