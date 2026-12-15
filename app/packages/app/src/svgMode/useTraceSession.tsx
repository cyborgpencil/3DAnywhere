import { useMemo } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import {
  useTraceSession as useFeatureTraceSession,
  type TraceSessionBridge,
} from '../../../features/svg-mode/src/useTraceSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { ShowToast } from '../files/projectFileActions';
import { getImageEntry } from '../images/imageRegistry';
import type { AppRuntime } from '../runtime';
import { LazyTraceChrome } from './LazyTraceChrome';
import { getLoadedSvgModeFeature, loadSvgModeFeature } from './svgModeLoader';

/** App wrapper hosting the feature-owned Trace image session (`svg-mode`). */
export function useTraceSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}) {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const bridge = useMemo<TraceSessionBridge>(
    () => ({
      loadFeature: loadSvgModeFeature,
      getLoadedFeature: getLoadedSvgModeFeature,
      getReadyImageEntry: (imageId) => {
        const entry = getImageEntry(imageId);
        return entry?.status === 'ready' ? { status: 'ready', version: entry.version } : undefined;
      },
      extractRaster: async (imageId) => {
        const imgEntry = getImageEntry(imageId);
        const mod = await loadSvgModeFeature();
        return imgEntry ? mod.extractImagePixels(imgEntry) : null;
      },
      computePlacement: (curDoc, imageNode, width, height) => {
        const mod = getLoadedSvgModeFeature();
        if (!mod) throw new Error('SVG Mode feature chunk is not loaded.');
        return mod.computeTraceImagePlacement(curDoc, imageNode, width, height);
      },
      runTraceJob: async (input) => {
        const mod = await loadSvgModeFeature();
        mod.ensureTraceWorkerRegistered(runtime);
        return mod.createTraceImageJobRunner(runtime.compute).run(input).promise;
      },
      cancelTraceJob: (imageId, kind) => {
        runtime.compute.cancelKey(kind, `trace:${imageId}`);
      },
      clearSelectionOnOpen: () => {
        runtime.sketchSelection.clear();
        runtime.idleNodeController.clearSelection();
      },
      projectToSketch: (pos) => runtime.projectToSketch(pos),
      handleCanvasTap: (state, pointMm) => {
        const mod = getLoadedSvgModeFeature();
        return mod
          ? mod.handleTraceCanvasTap(runtime, runtime.store.getCamera(), state, pointMm)
          : false;
      },
      renderChrome: (args) => (
        <LazyTraceChrome
          runtime={runtime}
          camera={camera}
          viewport={viewport}
          showToast={showToast}
          {...args}
        />
      ),
    }),
    [camera, runtime, showToast, viewport],
  );

  const session = useFeatureTraceSession({ host, doc, onBeforeOpen, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'trace-session',
    featureId: 'svg-mode',
    modeId: 'svg',
    lazy: true,
    isActive: () => session.open,
  });

  return session;
}

export type TraceSession = ReturnType<typeof useTraceSession>;
