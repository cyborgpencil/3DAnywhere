import type { ProjectDocument } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isPatternPadInvalid } from './patternNumberPad';
import { usePatternSession, type PatternSession } from './usePatternSession';

/** Builds the Linear pattern session from the model workspace and Outliner selection. */
export function usePatternFor(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onBeforeOpen: () => void;
  readonly startKernel: () => void;
}): PatternSession {
  const { runtime, doc, modelUi, outliner, showToast, onBeforeOpen, startKernel } = deps;
  return usePatternSession({
    runtime,
    doc,
    rebuild: runtime.model.rebuild,
    features: modelUi.timeline.features,
    meshes: runtime.model.rebuild.getMeshes(),
    selectedSolids: modelUi.selectedSolids,
    outlinerNodeId: outliner.selectedNodeId,
    timelineFeatureId: modelUi.timeline.selectedFeatureId,
    kernelStatus: modelUi.kernelStatus,
    showToast,
    setAppMode: modelUi.setAppMode,
    startKernel,
    onBeforeOpen,
    onSelectFeature: modelUi.timeline.onSelect,
  });
}

/** Keyboard / Enter / Esc / rail hooks for Linear pattern in the runtime action handler. */
export function buildPatternActionBindings(
  pattern: PatternSession,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (menu: OpenMenuKind) => void,
) {
  return {
    patternOpen: pattern.open,
    canApplyPattern: !isPatternPadInvalid(pad.padState),
    applyPattern: () => {
      pad.flushPad();
      pattern.applyPattern();
    },
    cancelPattern: () => {
      pad.clearPad();
      pattern.cancelPattern();
    },
    onPatternTap: () => {
      pad.clearPad();
      setOpenMenu('none');
      pattern.openPattern();
    },
  };
}
