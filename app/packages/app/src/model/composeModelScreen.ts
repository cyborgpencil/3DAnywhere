import { createElement, Fragment, type ReactNode } from 'react';
import type { OpenMenuKind, SketchScreenProps } from '@3da/ui';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { ModelWorkspace } from './useModelWorkspace';

/** Merges Extrude, timeline, kernel status, Outliner, and file-menu props onto SketchScreen props. */
export function composeModelScreenProps(
  assembled: Omit<
    SketchScreenProps,
    'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
  > & {
    readonly viewChrome: ReactNode;
  },
  modelUi: ModelWorkspace,
  setOpenMenu: (value: OpenMenuKind) => void,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
): typeof assembled {
  return {
    ...assembled,
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    extrudeOpen: modelUi.extrudeOpen,
    canExtrude: assembled.canExtrude || modelUi.hasExtrudeProfile,
    timeline: {
      ...modelUi.timeline,
      onEdit: (featureId) => {
        setOpenMenu('none');
        modelUi.timeline.onEdit(featureId);
      },
    },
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
    fileMenu: files.fileMenu,
    onExtrudeTap: () => {
      setOpenMenu('none');
      modelUi.onExtrudeTap();
    },
  };
}
