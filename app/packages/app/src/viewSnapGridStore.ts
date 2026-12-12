import type { DocumentStore, Unsubscribe, Vec3 } from '@3da/core';
import {
  buildSnapTempGrid,
  cameraFromDir,
  isCameraAlignedWithSnap,
  type NamedView,
  type SnapTempGridState,
} from '../../features/view-cube/src/index';

export type ViewSnapGridStore = {
  readonly getSnapTempGrid: () => SnapTempGridState | null;
  readonly setSnapTempGrid: (
    view: NamedView,
    targetCamera: ReturnType<DocumentStore['getCamera']>,
  ) => void;
  readonly clearSnapTempGrid: () => void;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

/**
 * Ephemeral View Cube snap temporary-grid state (never persisted in ProjectDocument or `.3da`).
 * Shows on any View Cube snap (face, edge, or corner) and hides automatically as soon as the
 * camera rotates/orbits away from the snapped view direction; zooming or panning keeps it visible.
 */
export function createViewSnapGridStore(
  store: DocumentStore,
  isAnimating: () => boolean,
): ViewSnapGridStore {
  let current: SnapTempGridState | null = null;
  let expectedFromDir: Vec3 | null = null;
  let snapPending = false;
  const listeners = new Set<() => void>();

  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const clear = (): void => {
    if (current === null && expectedFromDir === null && !snapPending) return;
    current = null;
    expectedFromDir = null;
    snapPending = false;
    notify();
  };

  store.subscribeCamera(() => {
    if (current === null || expectedFromDir === null) return;
    const aligned = isCameraAlignedWithSnap(store.getCamera(), expectedFromDir);
    if (aligned) {
      snapPending = false;
      return;
    }
    if (snapPending && isAnimating()) {
      return;
    }
    clear();
  });

  store.on('change', ({ document, previousDocument }) => {
    if (document.id !== previousDocument.id) {
      clear();
    }
  });

  return {
    getSnapTempGrid: () => current,
    setSnapTempGrid: (view, targetCamera) => {
      const next = buildSnapTempGrid(view, targetCamera);
      const nextDir = cameraFromDir(targetCamera);
      expectedFromDir = nextDir;
      snapPending = !isCameraAlignedWithSnap(store.getCamera(), nextDir);
      const unchanged =
        current !== null &&
        current.view === next.view &&
        current.frame.origin.x === next.frame.origin.x &&
        current.frame.origin.y === next.frame.origin.y &&
        current.frame.origin.z === next.frame.origin.z &&
        current.frame.normal.x === next.frame.normal.x &&
        current.frame.normal.y === next.frame.normal.y &&
        current.frame.normal.z === next.frame.normal.z &&
        current.frame.xAxis.x === next.frame.xAxis.x &&
        current.frame.xAxis.y === next.frame.xAxis.y &&
        current.frame.xAxis.z === next.frame.xAxis.z &&
        current.frame.yAxis.x === next.frame.yAxis.x &&
        current.frame.yAxis.y === next.frame.yAxis.y &&
        current.frame.yAxis.z === next.frame.yAxis.z;
      current = next;
      if (!unchanged) notify();
    },
    clearSnapTempGrid: clear,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
