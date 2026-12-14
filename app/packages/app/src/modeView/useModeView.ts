import { useMemo, useRef, useSyncExternalStore } from 'react';
import type { CameraState, NodeId, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { RenderGhostFlatBody, ViewportRect } from '@3da/ui';
import type { ModeView } from '../../../features/3d-view/src/outliner';
import type { BuiltFaceResults } from '../../../features/sketch-on-face/src/index';
import { viewModeFromCamera } from '../../../features/view-cube/src/index';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';
import { computeGhostFlatSvgTransform, type GhostFlatBodyOutline } from './ghostFlatOutline';
import {
  applyModeViewToSolids,
  ghostFlatBodyOutlines,
  ghostSketchLinework,
  modeViewFor,
} from './modeViewScene';

/** The current Part / Sketch mode view (which other-mode objects are ghosted). */
export function useModeView(runtime: AppRuntime): ModeView {
  return useSyncExternalStore(runtime.modeView.subscribe, runtime.modeView.getSnapshot);
}

/** The solids and the ghost sketch linework to draw once the mode view is applied for `uiMode`. */
export function useModeScene(
  runtime: AppRuntime,
  doc: ProjectDocument,
  rawSolids: readonly WorldSolidMesh[] | undefined,
  uiMode: 'sketch' | 'part' | undefined,
  extraSketchIds?: readonly NodeId[],
  selectedSketchIds?: readonly NodeId[],
  ghostHiddenSketchIds?: readonly NodeId[],
  outlinerSelectedSketchIds?: readonly NodeId[],
): {
  readonly solids: readonly WorldSolidMesh[] | undefined;
  readonly ghostSketches: ReturnType<typeof ghostSketchLinework>;
} {
  const snapshot = useModeView(runtime);
  const pick = useSyncExternalStore(runtime.pickState.subscribe, runtime.pickState.getSnapshot);
  const solids = useMemo(
    () =>
      uiMode !== undefined && rawSolids !== undefined
        ? applyModeViewToSolids(rawSolids, modeViewFor(snapshot, uiMode))
        : rawSolids,
    [rawSolids, uiMode, snapshot],
  );
  const pickedSet = useMemo(() => {
    if (!selectedSketchIds || selectedSketchIds.length === 0) return pick.pickedSketchIds;
    const merged = new Set(pick.pickedSketchIds);
    for (const id of selectedSketchIds) merged.add(id);
    return merged;
  }, [pick.pickedSketchIds, selectedSketchIds]);
  const ghostHiddenSet = useMemo(
    () =>
      ghostHiddenSketchIds && ghostHiddenSketchIds.length > 0
        ? new Set(ghostHiddenSketchIds)
        : undefined,
    [ghostHiddenSketchIds],
  );
  const orangeSelectedSet = useMemo(
    () =>
      outlinerSelectedSketchIds && outlinerSelectedSketchIds.length > 0
        ? new Set(outlinerSelectedSketchIds)
        : undefined,
    [outlinerSelectedSketchIds],
  );
  const ghostSketches = useMemo(
    () =>
      uiMode !== undefined
        ? ghostSketchLinework(
            doc,
            modeViewFor(snapshot, uiMode),
            {
              hover: pick.hoverSketchId,
              picked: pickedSet,
              orangeSelected: orangeSelectedSet,
              ghostHidden: ghostHiddenSet,
            },
            extraSketchIds,
            ghostHiddenSketchIds,
          )
        : null,
    [
      doc,
      uiMode,
      snapshot,
      pick.hoverSketchId,
      pickedSet,
      orangeSelectedSet,
      ghostHiddenSet,
      extraSketchIds,
      ghostHiddenSketchIds,
    ],
  );
  return { solids, ghostSketches };
}

/**
 * Memoised 2D ghost outlines for eye-on ghost bodies when the Sketch 2D view is face-on.
 * Returns `undefined` when off-axis (3D ghost draws instead) or outside Sketch mode.
 */
export function useGhostFlatBodies(
  runtime: AppRuntime,
  doc: ProjectDocument,
  camera: CameraState,
  viewport: ViewportRect,
  uiMode: 'sketch' | 'part',
  solids: readonly WorldSolidMesh[] | undefined,
  built?: BuiltFaceResults | null,
): { readonly bodies: readonly RenderGhostFlatBody[]; readonly transform: string } | undefined {
  const snapshot = useModeView(runtime);
  const cacheRef = useRef<Map<string, GhostFlatBodyOutline>>(new Map());
  const plane = useMemo(() => getActivePlaneFrame(doc, built), [doc, built]);
  const isFaceOn = uiMode === 'sketch' && viewModeFromCamera(camera, plane.normal) === 'sketch';

  const bodies = useMemo(() => {
    if (!isFaceOn || !solids || solids.length === 0) {
      return undefined;
    }
    const view = modeViewFor(snapshot, 'sketch');
    const out = ghostFlatBodyOutlines(solids, view, plane, cacheRef.current);
    return out.length > 0 ? out : undefined;
  }, [isFaceOn, snapshot, solids, plane]);

  if (!bodies) return undefined;
  return {
    bodies,
    transform: computeGhostFlatSvgTransform((pt) =>
      projectSketchToCanvas(pt, viewport, camera, plane),
    ),
  };
}
