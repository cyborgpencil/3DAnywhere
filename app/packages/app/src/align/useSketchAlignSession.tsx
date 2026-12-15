import { useCallback } from 'react';
import type { CameraState } from '@3da/core';
import {
  useSketchAlignSession as useFeatureSketchAlignSession,
  type SketchAlignSession,
  type SketchAlignViewSlice,
} from '../../../features/alignment-tools/src/useSketchAlignSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM } from '../sketchProjection';
import { loadAlignFeature, type AlignFeatureModule } from './alignFeatureLoader';
import { buildSketchAlignView } from './sketchAlignView';

export type { SketchAlignSession };

/** App wrapper hosting the lazily loaded feature-owned Sketch Align session (`alignment-tools`). */
export function useSketchAlignSession(deps: {
  readonly runtime: AppRuntime;
  readonly uiMode: 'sketch' | 'part';
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly activeToolId: string | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): SketchAlignSession {
  const { runtime, uiMode, camera, viewport, activeToolId, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const projectToSketch = useCallback(
    (pos: Parameters<AppRuntime['projectToSketch']>[0]) => runtime.projectToSketch(pos),
    [runtime],
  );
  const buildView = useCallback(
    (args: {
      readonly doc: Parameters<typeof buildSketchAlignView>[0]['doc'];
      readonly state: Parameters<typeof buildSketchAlignView>[0]['state'];
      readonly mod: unknown;
      readonly camera: CameraState;
      readonly viewport: { readonly width: number; readonly height: number };
    }): SketchAlignViewSlice =>
      buildSketchAlignView({
        doc: args.doc,
        state: args.state,
        mod: args.mod as AlignFeatureModule | null,
        camera: args.camera,
        viewport: args.viewport,
      }),
    [],
  );

  const session = useFeatureSketchAlignSession({
    host,
    uiMode,
    camera,
    viewport,
    activeToolId,
    canvasPxPerMm: CANVAS_PX_PER_MM,
    loadFeature: loadAlignFeature,
    projectToSketch,
    buildView,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'sketch-align-session',
    featureId: 'alignment-tools',
    modeId: 'sketch',
    lazy: true,
    isActive: () => session.open,
  });

  return session;
}
