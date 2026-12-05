import { useMemo, useSyncExternalStore } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { ModeView } from '../../../features/3d-view/src/outliner';
import type { AppRuntime } from '../runtime';
import { applyModeViewToSolids, ghostSketchLinework, modeViewFor } from './modeViewScene';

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
  const ghostSketches = useMemo(
    () =>
      uiMode !== undefined
        ? ghostSketchLinework(doc, modeViewFor(snapshot, uiMode), {
            hover: pick.hoverSketchId,
            picked: pick.pickedSketchIds,
          })
        : null,
    [doc, uiMode, snapshot, pick.hoverSketchId, pick.pickedSketchIds],
  );
  return { solids, ghostSketches };
}
