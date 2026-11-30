import { createElement, Fragment, type ReactNode } from 'react';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import type { SketchScreenProps } from '@3da/ui';
import { jumpCameraTo } from '../cameraAnimation';
import type { AppRuntime } from '../runtime';
import type { ModelWorkspace } from './useModelWorkspace';
import type { OpenMenuKind } from '@3da/ui';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';

/** Merges Extrude/timeline/model-mode controls onto assembled SketchScreen props. */
export function composeModelScreenProps(
  assembled: Omit<
    SketchScreenProps,
    'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
  > & {
    readonly viewChrome: ReactNode;
  },
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  setOpenMenu: (value: OpenMenuKind) => void,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
): typeof assembled {
  return {
    ...assembled,
    viewChrome: createElement(
      Fragment,
      null,
      assembled.viewChrome,
      modelUi.chrome,
      outliner.panel,
      files.chrome,
    ),
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: {
      ...files.fileMenu,
      showSketchDimensions: assembled.showSketchDimensions,
      onToggleShowSketchDimensions: assembled.onToggleShowSketchDimensions,
    },
    onProjectNameTap: files.onProjectNameTap,
    appMode: modelUi.appMode,
    onSelectModeModel: () => {
      jumpCameraTo(runtime, defaultIsoCamera(runtime.store.getCamera()));
      setOpenMenu('none');
      modelUi.setAppMode('model');
    },
    onSelectMode3dView: () => {
      assembled.onSelectMode3dView();
      modelUi.setAppMode('3d-view');
    },
    onSelectModeSketch: () => {
      assembled.onSelectModeSketch();
      modelUi.setAppMode('sketch');
    },
    onExtrudeTap: modelUi.onExtrudeTap,
    selectionFilters: modelUi.filterRail,
  };
}
