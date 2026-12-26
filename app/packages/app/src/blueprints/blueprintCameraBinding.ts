import {
  setBlueprintBoxViewCommand,
  type CameraState,
  type DocumentBlueprint,
  type ProjectDocument,
} from '@3da/core';
import { cancelCameraAnimation } from '../cameraAnimation';
import type { AppRuntime } from '../runtime';
import { getBlueprintUiState, patchBlueprintUi, setBlueprintLiveView } from './blueprintUiState';
import {
  blueprintViewFromCamera,
  blueprintViewsEqual,
  cameraFromBlueprintView,
} from './blueprintViewMath';

/** Delay before an orbit is saved into the document (as a transient, non-undo change). */
export const BLUEPRINT_VIEW_PERSIST_MS = 400;

export type BlueprintCameraBinding = {
  /** Snaps the main camera (and so the ViewCube) to the given box's current view. */
  readonly bind: (boxId: string) => void;
  /** Saves the selected box's live view into the document now. */
  readonly flush: () => void;
  /** Remembers the Part camera so leaving the sheet can restore it. */
  readonly saveMainCamera: () => void;
  readonly restoreMainCamera: () => void;
  /** Starts mirroring main-camera changes into the selected box view; returns the stop function. */
  readonly start: () => () => void;
};

export function findActiveBlueprint(
  doc: Pick<ProjectDocument, 'blueprints'>,
  activeId: string | null,
): DocumentBlueprint | null {
  const list = doc.blueprints ?? [];
  return list.find((b) => b.id === activeId) ?? list[0] ?? null;
}

/**
 * Binds the main ViewCube/camera to the selected blueprint box: selecting a box snaps the camera to
 * that box's view, and any camera move (ViewCube click or drag, middle-drag orbit, wheel) updates
 * only the selected box's view. Other boxes keep their own independent views.
 */
export function createBlueprintCameraBinding(
  runtime: AppRuntime,
  getDoc: () => ProjectDocument,
): BlueprintCameraBinding {
  let applying = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let savedCamera: CameraState | null = null;

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const ui = getBlueprintUiState();
    if (!ui.selectedBoxId) return;
    const bp = findActiveBlueprint(getDoc(), ui.activeBlueprintId);
    const live = ui.liveViews[ui.selectedBoxId];
    const box = bp?.boxes.find((b) => b.id === ui.selectedBoxId);
    if (!bp || !box || !live || blueprintViewsEqual(box.view, live)) return;
    runtime.store.applyTransient(setBlueprintBoxViewCommand(bp.id, box.id, live));
  };

  const bind = (boxId: string): void => {
    const ui = getBlueprintUiState();
    const bp = findActiveBlueprint(getDoc(), ui.activeBlueprintId);
    const box = bp?.boxes.find((b) => b.id === boxId);
    if (!box) return;
    const view = ui.liveViews[boxId] ?? box.view;
    cancelCameraAnimation();
    applying = true;
    try {
      runtime.store.setCamera(cameraFromBlueprintView(runtime.store.getCamera(), view));
      runtime.store.flushCameraNotifications();
    } finally {
      applying = false;
    }
  };

  const onCamera = (): void => {
    if (applying) return;
    const ui = getBlueprintUiState();
    if (!ui.open || !ui.selectedBoxId) return;
    setBlueprintLiveView(ui.selectedBoxId, blueprintViewFromCamera(runtime.store.getCamera()));
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, BLUEPRINT_VIEW_PERSIST_MS);
  };

  return {
    bind,
    flush,
    saveMainCamera: () => {
      savedCamera = runtime.store.getCamera();
    },
    restoreMainCamera: () => {
      if (!savedCamera) return;
      const camera = savedCamera;
      savedCamera = null;
      cancelCameraAnimation();
      applying = true;
      try {
        runtime.store.setCamera(camera);
        runtime.store.flushCameraNotifications();
      } finally {
        applying = false;
      }
    },
    start: () => {
      const stop = runtime.store.subscribeCamera(onCamera);
      return () => {
        stop();
        flush();
      };
    },
  };
}

/** Clears selection and live views when the project changes or the sheet is reset. */
export function clearBlueprintSelection(): void {
  patchBlueprintUi({ selectedBoxId: null, liveViews: {} });
}
