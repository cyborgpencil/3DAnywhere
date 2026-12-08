import { createElement, Fragment, type ReactNode } from 'react';
import type { OpenMenuKind } from '@3da/ui';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import { LazyPartEmptyState } from '../panels/LazyPanels';
import type { useNumberPadControls } from '../useSketchNumberPad';

import type { SelectLayerOptions } from './modelSelectLayerHelpers';

export type PartEmptyAndSettingsOptions = {
  readonly blocked?: boolean | undefined;
  readonly showLockedViewGrid?: boolean | undefined;
  readonly onToggleLockedViewGrid?: (() => void) | undefined;
  readonly onSwitchToSketch?: (() => void) | undefined;
  readonly constructChrome?: ReactNode;
  readonly newSketchPick?: SelectLayerOptions['newSketchPick'];
};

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

export function buildPartEmptyViewChrome(
  viewChrome: ReactNode,
  visible: boolean,
  onOpenImport: (() => void) | undefined,
  extra?: PartEmptyAndSettingsOptions,
): ReactNode {
  return createElement(
    Fragment,
    null,
    viewChrome,
    visible
      ? createElement(LazyPartEmptyState, {
          visible: true,
          onSwitchToSketch: () => {
            extra?.onSwitchToSketch?.();
          },
          onOpenImport: () => {
            onOpenImport?.();
          },
        })
      : null,
  );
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
