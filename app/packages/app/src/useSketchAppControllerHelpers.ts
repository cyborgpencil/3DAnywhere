import type { Tool, ToolEvent } from '@3da/core';
import type { AppRuntime } from './runtime';
import type { useStep2Controller } from './useStep2Controller';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { MoveSession } from './move/useMoveSession';
import type { SplitSession } from './split/useSplitSession';
import type { PatternSession } from './pattern/usePatternSession';
import type { ArtworkSessions } from './machine/artworkSessions';
import type { ProjectImageSessions } from './images/useProjectImageSessions';
import type { useConstructSession } from './construct/useConstructSession';
import type { ParamAddonSession } from './paramAddon/useParamAddonSession';
import type { ProjectFilesWorkspace } from './files/useProjectFiles';
import type { MachineExportSession } from './machine/useMachineExport';
import { overlayActionArgs } from './overlayActionArgs';
import { usePartAlignForController } from './align/alignChrome';
import { usePartMeasureForController } from './measure/measureChrome';
import { useSketchAuxTools } from './sketchAux';
import type { useRuntimeSubscriptions } from './sketchControllerHelpers';
import { useUiBridgesAndBackNav } from './sketchControllerWiring';
import {
  constructActionCallbacks,
  useCollapseOnIdleTool,
  useSyncSketchSelectOptions,
  useUiOverlayState,
} from './sketchSubToolWorkspaces';
import { useRuntimeActionHooks } from './useSketchNumberPad';

export type UiOverlayWiringDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly pattern: PatternSession;
  readonly artwork: ArtworkSessions;
  readonly projectImages: ProjectImageSessions;
  readonly files: ProjectFilesWorkspace;
  readonly construct: ReturnType<typeof useConstructSession>;
  readonly paramAddon: ParamAddonSession;
  readonly uiMode: 'sketch' | 'part';
  readonly machineExport: MachineExportSession;
  readonly trace: Parameters<typeof overlayActionArgs>[0]['trace'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast: () => void;
  readonly onExportProject: (() => void) | undefined;
  readonly onExtrudeShortcut: () => void;
  readonly onSketchOnFace: () => boolean;
  readonly onChangePlaneTap: (event: ToolEvent) => boolean;
  readonly onOpenSvgExtrude?: (() => void) | undefined;
  readonly onEnterSvgModeWith?: ((fn: () => void) => void) | undefined;
};

export function useUiOverlayWiring(deps: UiOverlayWiringDeps) {
  const uiState = useUiOverlayState();
  useSyncSketchSelectOptions(deps.runtime, uiState);
  useCollapseOnIdleTool(deps.rt.toolSnapshot.activeToolId, uiState.setPopupCollapsed);
  const { pad, handlers, backNav, blockedPromptOpen } = useUiBridgesAndBackNav({
    runtime: deps.runtime,
    rt: deps.rt,
    activeTool: deps.activeTool,
    numericFieldKeys: deps.numericFieldKeys,
    step2: deps.step2,
    modelUi: deps.modelUi,
    move: deps.move,
    split: deps.split,
    pattern: deps.pattern,
    artwork: deps.artwork,
    projectImages: deps.projectImages,
    showToast: deps.showToast,
    clearToast: deps.clearToast,
    uiState,
  });
  const aux = useSketchAuxTools(deps.runtime);
  const partMeasure = usePartMeasureForController({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    uiMode: deps.uiMode,
    splitOpen: deps.split.open,
    patternOpen: deps.pattern.open,
    onClearPointMeasure: aux.cancel,
  });
  const partAlign = usePartAlignForController({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    uiMode: deps.uiMode,
    splitOpen: deps.split.open,
    patternOpen: deps.pattern.open,
    onBeforeOpen: () => {
      aux.cancel();
      partMeasure.cancel();
    },
    showToast: deps.showToast,
  });
  useRuntimeActionHooks(
    overlayActionArgs({
      ...deps,
      uiState,
      pad,
      handlers,
      blockedPromptOpen,
      aux,
      partMeasure,
      partAlign,
      machineExportOpen: deps.machineExport.open,
      onOpenMachineExport: deps.machineExport.openExportMachine,
      onCloseMachineExport: deps.machineExport.closeExportMachine,
      trace: deps.trace,
      onOpenSvgExtrude: deps.onOpenSvgExtrude,
      onEnterSvgModeWith: deps.onEnterSvgModeWith,
      ...constructActionCallbacks(uiState, deps.construct),
      paramAddonOpen: deps.paramAddon.open,
      cancelParamAddon: deps.paramAddon.cancel,
      onParamAddonTap: () => {
        uiState.setOpenMenu('none');
        deps.paramAddon.openPanel();
      },
      onBoltTap: () => {
        uiState.setOpenMenu('none');
        deps.paramAddon.openBolt();
      },
      onNutTap: () => {
        uiState.setOpenMenu('none');
        deps.paramAddon.openNut();
      },
      onBoltToolTap: () => {
        uiState.setOpenMenu('none');
        deps.paramAddon.openBolt();
      },
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux, partMeasure, partAlign };
}
