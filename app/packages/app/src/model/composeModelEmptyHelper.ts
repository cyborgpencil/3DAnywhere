import type { ReactNode } from 'react';
import type { OpenMenuKind, RailFlyoutItem } from '@3da/ui';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import { createFilletNumberPadBridge } from '../fillet/filletNumberPad';
import { createBridgeNumberPadBridge } from '../bridge/bridgeNumberPad';
import { createHoleNumberPadBridge } from '../hole/holeNumberPad';
import { createRevolveNumberPadBridge } from '../revolve/revolveNumberPad';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { createExtrudeNumberPadBridge } from './extrudeNumberPad';
import { createMoveNumberPadBridge } from './moveNumberPad';
import type { SelectLayerOptions } from './modelSelectLayerHelpers';
import type { ModelWorkspace } from './useModelWorkspace';

export type PartEmptyAndSettingsOptions = {
  readonly blocked?: boolean | undefined;
  readonly camActive?: boolean | undefined;
  readonly meshActive?: boolean | undefined;
  readonly showLockedViewGrid?: boolean | undefined;
  readonly onToggleLockedViewGrid?: (() => void) | undefined;
  readonly onSwitchToSketch?: (() => void) | undefined;
  readonly constructChrome?: ReactNode;
  readonly solidToolsChrome?: ReactNode;
  readonly solidToolsOpen?: boolean | undefined;
  readonly partSketchItems?: readonly RailFlyoutItem[] | undefined;
  readonly partMoreItems?: readonly RailFlyoutItem[] | undefined;
  readonly newSketchPick?: SelectLayerOptions['newSketchPick'];
  readonly paintRadiusPx?: number | undefined;
};

/** Builds Extrude, Revolve, and Move custom NumberPad bridges for the active model workspace. */
export function buildModelNumberPadBridges(
  modelUi: ModelWorkspace,
  runtime: AppRuntime,
): readonly CustomNumberPadBridge[] {
  return [
    createExtrudeNumberPadBridge({
      isOpen: () => modelUi.extrudeOpen,
      getDraft: () => modelUi.draft,
      isOpenSketch: () => modelUi.openSketch,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.updateExtrudeDraft,
    }),
    createRevolveNumberPadBridge({
      isOpen: () => modelUi.revolveOpen,
      getDraft: () => modelUi.revolveDraft,
      updateDraft: modelUi.updateRevolveDraft,
    }),
    createMoveNumberPadBridge({
      isOpen: () => modelUi.moveGizmo.open,
      getMode: modelUi.moveGizmo.getMode,
      getDeltaMm: modelUi.moveGizmo.getDeltaMm,
      getUnits: () => runtime.store.getDocument().units,
      updateDeltaMm: modelUi.moveGizmo.updateDeltaMm,
      hasRotation: () => true,
      getRotationDeg: modelUi.moveGizmo.getRotationDeg,
      updateRotationDeg: modelUi.moveGizmo.updateRotationDeg,
      getScale: modelUi.moveGizmo.getScale,
      updateScale: modelUi.moveGizmo.updateScale,
    }),
    createHoleNumberPadBridge({
      isOpen: () => modelUi.holeOpen,
      getDraft: () => modelUi.hole.draft,
      getSelectedPointIndex: () => modelUi.hole.selectedPointIndex,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.hole.updateDraft,
      updatePointCoord: modelUi.hole.updatePointCoord,
      updateHoleCount: modelUi.hole.updateHoleCount,
      updateHoleSpacing: modelUi.hole.updateHoleSpacing,
      updateReferenceOffset: modelUi.hole.updateReferenceOffset,
      updateReference2Offset: modelUi.hole.updateReference2Offset,
    }),
    createFilletNumberPadBridge({
      isOpen: () => modelUi.fillet.draft !== null,
      getDraft: () => modelUi.fillet.draft,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.fillet.updateDraft,
    }),
    createBridgeNumberPadBridge({
      isOpen: () => modelUi.bridge.open,
      getDraft: () => modelUi.bridge.draft,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.bridge.updateDraft,
    }),
  ];
}

export function fileMenuWithSearch(
  files: ProjectFilesWorkspace,
  setOpenMenu: (value: OpenMenuKind) => void,
  onExportMachine?: () => void,
  extra?: PartEmptyAndSettingsOptions,
): ProjectFilesWorkspace['fileMenu'] {
  return {
    ...files.fileMenu,
    ...(onExportMachine
      ? {
          onExportMachine: () => {
            setOpenMenu('none');
            onExportMachine();
          },
        }
      : {}),
    ...(extra?.onToggleLockedViewGrid
      ? {
          showLockedViewGrid: Boolean(extra.showLockedViewGrid),
          onToggleLockedViewGrid: extra.onToggleLockedViewGrid,
        }
      : {}),
    onCommandSearch: () => {
      setOpenMenu('command-search');
    },
  };
}

export function buildModelPadShared(
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const padState = pad.padState;
  return {
    padState,
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
  };
}
