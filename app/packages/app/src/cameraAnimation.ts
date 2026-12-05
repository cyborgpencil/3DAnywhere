import {
  SNAP_DURATION_MS,
  easeCameraSnap,
  interpolateCamera,
} from '../../features/view-cube/src/index';
import type { CameraState } from '@3da/core';
import { prefersReducedMotion } from '@3da/ui';
import type { AppRuntime } from './runtime';

let generation = 0;
let frame = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/** True from the moment a view snap is scheduled until its last frame (or a cancel). */
export function isCameraAnimating(): boolean {
  return frame !== 0;
}

/** Notified when a snap starts or ends; the test harness publishes it as `cameraAnimating`. */
export function subscribeCameraAnimation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Stops an in-flight view snap so a new gesture can take over immediately. */
export function cancelCameraAnimation(): void {
  generation += 1;
  if (frame !== 0) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    frame = 0;
    notify();
  }
}

/**
 * Animates the store camera from its current state to `target` over SNAP_DURATION_MS (ease-out).
 * Jumps instantly when requestAnimationFrame is missing or the device prefers reduced motion.
 */
export function animateCameraTo(runtime: AppRuntime, target: CameraState): void {
  cancelCameraAnimation();
  const from = runtime.store.getCamera();
  if (typeof requestAnimationFrame !== 'function' || prefersReducedMotion()) {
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
    notify();
  };
  frame = requestAnimationFrame(step);
  notify();
}

/** Sets the camera at once and stops any in-flight snap, so the snap can't overwrite it later. */
export function jumpCameraTo(runtime: AppRuntime, target: CameraState): void {
  cancelCameraAnimation();
  runtime.store.setCamera(target);
}
