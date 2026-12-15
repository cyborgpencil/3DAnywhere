import type { CameraState } from '../document/types';
import type { DocumentStore } from '../store/documentStoreTypes';

type Unsubscribe = () => void;

export type ImperativeCameraLane = 'world' | 'overlay';

export type ImperativeCameraFrameListener = (camera: CameraState) => void;

export type ImperativeCameraStats = {
  readonly framePasses: number;
  readonly worldNotifies: number;
  readonly overlayNotifies: number;
  readonly maxPassesPerTurn: number;
  readonly worldSubscribers: number;
  readonly overlaySubscribers: number;
};

export type ImperativeCameraHost = {
  readonly getCamera: () => CameraState;
  readonly subscribeFrame: (
    listener: ImperativeCameraFrameListener,
    lane?: ImperativeCameraLane,
  ) => Unsubscribe;
  readonly flush: () => void;
  readonly getStats: () => ImperativeCameraStats;
  readonly resetStats: () => void;
  readonly dispose: () => void;
};

function notifyLane(
  listeners: ReadonlySet<ImperativeCameraFrameListener>,
  camera: CameraState,
): number {
  if (listeners.size === 0) return 0;
  for (const listener of [...listeners]) {
    listener(camera);
  }
  return listeners.size;
}

/**
 * Coordinates Three.js camera updates (`world`) and DOM/SVG overlay projections (`overlay`)
 * inside a single synchronous pass per camera store notification, bypassing React re-renders.
 */
export function createImperativeCameraHost(store: DocumentStore): ImperativeCameraHost {
  const worldListeners = new Set<ImperativeCameraFrameListener>();
  const overlayListeners = new Set<ImperativeCameraFrameListener>();
  let framePasses = 0;
  let worldNotifies = 0;
  let overlayNotifies = 0;
  let maxPassesPerTurn = 0;
  let passesThisTurn = 0;
  let turnResetScheduled = false;
  let disposed = false;
  let lastDispatchedCamera: CameraState | null = null;

  const scheduleTurnReset = (): void => {
    if (turnResetScheduled) return;
    turnResetScheduled = true;
    queueMicrotask(() => {
      passesThisTurn = 0;
      turnResetScheduled = false;
    });
  };

  const runPass = (camera: CameraState): void => {
    if (disposed) return;
    lastDispatchedCamera = camera;
    framePasses += 1;
    passesThisTurn += 1;
    if (passesThisTurn > maxPassesPerTurn) maxPassesPerTurn = passesThisTurn;
    scheduleTurnReset();
    // Sync the 3D scene camera first so overlays/raycasters see the matching view.
    worldNotifies += notifyLane(worldListeners, camera);
    overlayNotifies += notifyLane(overlayListeners, camera);
  };

  const unsubscribeStore = store.subscribeCamera(() => {
    runPass(store.getCamera());
  });

  return {
    getCamera: () => store.getCamera(),
    subscribeFrame: (listener, lane = 'overlay') => {
      if (disposed) return () => undefined;
      const set = lane === 'world' ? worldListeners : overlayListeners;
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    flush: () => {
      if (disposed) return;
      store.flushCameraNotifications();
      const current = store.getCamera();
      if (lastDispatchedCamera !== current) {
        runPass(current);
      }
    },
    getStats: () => ({
      framePasses,
      worldNotifies,
      overlayNotifies,
      maxPassesPerTurn,
      worldSubscribers: worldListeners.size,
      overlaySubscribers: overlayListeners.size,
    }),
    resetStats: () => {
      framePasses = 0;
      worldNotifies = 0;
      overlayNotifies = 0;
      maxPassesPerTurn = 0;
      passesThisTurn = 0;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      unsubscribeStore();
      worldListeners.clear();
      overlayListeners.clear();
    },
  };
}
