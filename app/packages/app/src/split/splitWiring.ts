import type { CameraState, ProjectDocument } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isSplitPadInvalid } from './splitNumberPad';
import { useSplitSession, type SplitSession } from './useSplitSession';

/** Builds the Split body session from the model workspace and Outliner selection. */
export function useSplitFor(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly camera?: CameraState | undefined;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onBeforeOpen: () => void;
  readonly startKernel: () => void;
}): SplitSession {
  const {
    runtime,
    doc,
    modelUi,
    outliner,
    camera,
    viewport,
    showToast,
    onBeforeOpen,
    startKernel,
  } = deps;
  return useSplitSession({
    runtime,
    doc,
    rebuild: runtime.model.rebuild,
    features: modelUi.timeline.features,
    meshes: runtime.model.rebuild.getMeshes(),
    selectedSolids: modelUi.selectedSolids,
    outlinerNodeId: outliner.selectedNodeId,
    timelineFeatureId: modelUi.timeline.selectedFeatureId,
    kernelStatus: modelUi.kernelStatus,
    camera,
    viewport,
    showToast,
    setAppMode: modelUi.setAppMode,
    startKernel,
    onBeforeOpen,
    onSelectFeature: modelUi.timeline.onSelect,
  });
}

/** Keyboard / Enter / Esc / rail hooks for Split body in the runtime action handler. */
export function buildSplitActionBindings(
  split: SplitSession,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (menu: OpenMenuKind) => void,
) {
  return {
    splitOpen: split.open,
    canApplySplit: !isSplitPadInvalid(pad.padState),
    applySplit: () => {
      pad.flushPad();
      split.applySplit();
    },
    cancelSplit: () => {
      pad.clearPad();
      split.cancelSplit();
    },
    onSplitTap: () => {
      pad.clearPad();
      setOpenMenu('none');
      split.openSplit();
    },
  };
}
