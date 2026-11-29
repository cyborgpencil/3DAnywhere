import {
  SNAP_DURATION_MS,
  easeCameraSnap,
  interpolateCamera,
} from '../../features/view-cube/src/index';
import type { CameraState } from '@3da/core';
import type { AppRuntime } from './runtime';

let generation = 0;
let frame = 0;

/** Stops an in-flight view snap so a new gesture can take over immediately. */
export function cancelCameraAnimation(): void {
  generation += 1;
  if (frame !== 0 && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

/** Animates the store camera from its current state to `target` over SNAP_DURATION_MS. */
export function animateCameraTo(runtime: AppRuntime, target: CameraState): void {
  cancelCameraAnimation();
  const from = runtime.store.getCamera();
  if (typeof requestAnimationFrame !== 'function') {
    runtime.store.setCamera(target);
    return;
  }
  const my = generation;
  const started = performance.now();
  const step = (now: number): void => {
    if (my !== generation) {
      return;
    }
    const t = Math.min(1, (now - started) / SNAP_DURATION_MS);
    runtime.store.setCamera(interpolateCamera(from, target, easeCameraSnap(t)));
    if (t < 1) {
      frame = requestAnimationFrame(step);
      return;
    }
    frame = 0;
  };
  frame = requestAnimationFrame(step);
}
