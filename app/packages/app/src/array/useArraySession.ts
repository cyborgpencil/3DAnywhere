import { createElement, useCallback, type ReactNode } from 'react';
import type { CameraState, NodeId, ProjectDocument } from '@3da/core';
import { linearArrayCopyCount, linearArrayOffsets, type LinearArrayParams } from '@3da/sketch';
import {
  applySketchArrayViaHost,
  arrayableSelection,
  useArraySession as useFeatureArraySession,
  withArrayScreenProps,
  type ArraySession,
  type SketchArrayState,
} from '../../../features/pattern/src/useArraySession';
import { createAppFeatureHost } from '../featureHost/createAppFeatureHost';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';
import { ArrayPanel } from './ArrayPanel';
import { buildArrayPreviewPolylines } from './arrayPreview';

export { arrayableSelection, withArrayScreenProps, type ArraySession };

export type ArraySessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: string;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  /** Part mode: Array on a selected body opens the Linear pattern feature. */
  readonly openPartArray: () => void;
  readonly partArrayOpen: boolean;
};

/** Applies a Linear Array of `entityIds` as one undo step; returns the number of new entities. */
export function applySketchArray(
  runtime: AppRuntime,
  entityIds: readonly NodeId[],
  params: LinearArrayParams,
): number {
  const host = createAppFeatureHost({ runtime });
  return applySketchArrayViaHost(
    host,
    entityIds,
    (ids) => {
      runtime.sketchSelection.replace(ids);
    },
    linearArrayOffsets(params),
  );
}

function ArrayPreviewSvg(props: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly state: SketchArrayState;
}): ReactNode {
  const { doc, viewport, state } = props;
  const camera = useLiveOverlayCamera(props.camera);
  const sketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  const frame = getActivePlaneFrame(doc);
  const polylines = buildArrayPreviewPolylines(
    sketch?.kind === 'sketch' ? sketch : null,
    state.entityIds,
    linearArrayOffsets(state.params),
  );
  return createElement(
    'svg',
    { className: 'array-preview-svg', 'data-testid': 'array-preview', 'aria-hidden': true },
    polylines.map((poly, index) =>
      createElement('polyline', {
        key: index,
        points: poly
          .map((p) => {
            const px = projectSketchToCanvas(p, viewport, camera, frame);
            return `${px.x.toFixed(1)},${px.y.toFixed(1)}`;
          })
          .join(' '),
        fill: 'none',
        stroke: '#2ec4c6',
        strokeOpacity: 0.65,
        strokeWidth: 1.6,
        strokeDasharray: '5 4',
        'data-testid': 'array-preview-copy',
      }),
    ),
  );
}

/** App wrapper hosting the feature-owned Sketch Array session (`pattern`). */
export function useArraySession(deps: ArraySessionDeps): ArraySession {
  const { runtime, doc, camera, viewport, uiMode, showToast, openPartArray, partArrayOpen } = deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const getSelectedIds = useCallback(
    () => runtime.sketchSelection.getSnapshot().entityIds,
    [runtime.sketchSelection],
  );
  const replaceSelection = useCallback(
    (ids: readonly NodeId[]) => {
      runtime.sketchSelection.replace(ids);
    },
    [runtime.sketchSelection],
  );

  const core = useFeatureArraySession({
    host,
    uiMode,
    openPartArray,
    partArrayOpen,
    getSelectedSketchEntityIds: getSelectedIds,
    replaceSketchSelection: replaceSelection,
    getOffsets: linearArrayOffsets,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'array-session',
    featureId: 'pattern',
    modeId: 'sketch',
    lazy: false,
    isActive: () => core.open,
  });

  const s = core.state;
  const panel = s
    ? createElement(ArrayPanel, {
        params: s.params,
        copies: linearArrayCopyCount(s.params),
        selectedCount: s.entityIds.length,
        unitLabel: doc.units.displayUnit,
        onChange: core.patchParams,
        onApply: core.applyArray,
        onCancel: core.cancelArray,
      })
    : null;

  const preview = s ? createElement(ArrayPreviewSvg, { doc, camera, viewport, state: s }) : null;

  return {
    open: core.open,
    active: core.active,
    openArray: core.openArray,
    cancelArray: core.cancelArray,
    panel,
    preview,
  };
}
