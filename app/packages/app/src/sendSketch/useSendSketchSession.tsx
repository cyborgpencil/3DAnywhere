import { useCallback, type ReactElement } from 'react';
import type { ProjectDocument } from '@3da/core';
import { useSendSketchSession as useFeatureSendSketchSession } from '../../../features/sketch-on-face/src/useSendSketchSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import {
  getLoadedSendSketchFeature,
  loadSendSketchFeature,
  type SendSketchFeatureModule,
} from './sendSketchLoader';

type SendTarget = Parameters<SendSketchFeatureModule['executeSendSketch']>[1];

/** App wrapper hosting the feature-owned Send Sketch session (`sketch-on-face`). */
export function useSendSketchSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly selectedCount: number;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, selectedCount, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const getCanvasWidth = useCallback(() => runtime.getCanvasSize().width, [runtime]);
  const getSelectedEntityCount = useCallback(
    () => runtime.sketchSelection.getSnapshot().entityIds.length,
    [runtime.sketchSelection],
  );

  const core = useFeatureSendSketchSession<SendSketchFeatureModule>({
    host,
    loadFeature: loadSendSketchFeature,
    getLoadedFeature: getLoadedSendSketchFeature,
    subscribeCanvasSize: runtime.subscribeCanvasSize,
    getCanvasWidth,
    getSelectedSketchEntityCount: getSelectedEntityCount,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'send-sketch-session',
    featureId: 'sketch-on-face',
    modeId: 'sketch',
    lazy: true,
    isActive: () => core.open,
  });

  const panelChrome: ReactElement | null =
    core.open && core.mod ? (
      <core.mod.SendSketchPopup
        open={core.open}
        doc={doc}
        sourceSketchId={doc.activeSketchId}
        selectedCount={selectedCount}
        innerScreen={core.innerScreen}
        onClose={core.closeSendSketch}
        onSelectTarget={(target: SendTarget) => {
          core.closeSendSketch();
          core.mod?.executeSendSketch(runtime, target, showToast);
        }}
      />
    ) : null;

  return {
    open: core.open,
    openSendSketch: core.openSendSketch,
    closeSendSketch: core.closeSendSketch,
    panelChrome,
  };
}
