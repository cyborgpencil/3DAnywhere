import { createSketchCommand, is3DSketch, type CameraState, type NodeId } from '@3da/core';
import { defaultIsoCamera, isExactXyTopOrtho } from '../../../features/view-cube/src/index';
import { jumpCameraTo } from '../cameraAnimation';
import { autoSendFinishedSketchTo2D } from '../draw/drawLayersState';
import type { AppRuntime } from '../runtime';
import { loadWorldView } from '../world/worldViewLoader';
import { loadSketch3D } from './sketch3dLoader';

/** Ensures an active 3D sketch is viewed from a 3D orbit perspective rather than flat XY. */
export function ensure3DSketchOrbitCamera(runtime: AppRuntime): void {
  const cam: CameraState = runtime.store.getCamera();
  if (isExactXyTopOrtho(cam)) {
    jumpCameraTo(runtime, defaultIsoCamera(cam));
  }
}

/** Creates a free-space 3D sketch, switches to 3D orbit view, and activates `sketch.line`. */
export function create3DSketch(
  runtime: AppRuntime,
  options?: {
    readonly initialToolId?: string | undefined;
    readonly showToast?: ((text: string, tone?: 'success' | 'warn') => void) | undefined;
  },
): NodeId | null {
  void loadSketch3D().catch(() => undefined);
  void loadWorldView().catch(() => undefined);
  runtime.toolManager.deactivate({ force: 'discard' });
  runtime.sketchSelection.clear();
  runtime.idleNodeController.clearSelection();
  runtime.setLockedFace(null);
  autoSendFinishedSketchTo2D(runtime);
  const sketchId = runtime.nextId();
  runtime.store.dispatch(createSketchCommand({ id: sketchId, space: '3d', activate: true }));
  ensure3DSketchOrbitCamera(runtime);
  const toolId = options?.initialToolId ?? 'sketch.line';
  runtime.toolManager.activate(toolId, { force: 'discard' });
  options?.showToast?.('3D Sketch active — Tab flips plane, X/Y/Z locks axis');
  return sketchId;
}

/** True when `sketchId` in `runtime` is a 3D sketch node. */
export function isActiveSketch3D(runtime: AppRuntime): boolean {
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId === null) return false;
  return is3DSketch(doc.nodes[doc.activeSketchId]);
}
