import {
  applyViewGestureToCamera,
  createSketchCommand,
  findBasePlaneId,
  setActiveSketchCommand,
  type BasePlaneName,
  type CameraProjection,
  type InputModifiers,
  type NodeId,
} from '@3da/core';
import {
  cameraDistance,
  cameraForNamedView,
  defaultIsoCamera,
  fitCameraToSketchPoints,
  lookAtPlaneFrame,
  lookAtTarget,
  namedViewFromCubePick,
  resolveLookAtTarget,
  rollCamera,
  setProjection,
  toggleProjection,
  type CubeFace,
  type LookAtSelectionRef,
  type LookAtSolid,
  type LookAtTarget,
} from '../../features/view-cube/src/index';
import type { AppRuntime } from './runtime';
import { animateCameraTo, cancelCameraAnimation } from './cameraAnimation';
import { CANVAS_PX_PER_MM, getActivePlaneFrame } from './sketchProjection';
import { buildWorldSketchModel } from './worldSketchBuilder';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setCam(
  runtime: AppRuntime,
  next: ReturnType<AppRuntime['store']['getCamera']>,
  animated = true,
): void {
  if (animated) {
    animateCameraTo(runtime, next);
    return;
  }
  cancelCameraAnimation();
  runtime.store.setCamera(next);
}

export function lookAtActiveSketch(runtime: AppRuntime): void {
  const cam = runtime.store.getCamera();
  setCam(runtime, lookAtPlaneFrame(cam, getActivePlaneFrame(runtime.store.getDocument())));
}

export function finishActiveSketch(runtime: AppRuntime): void {
  runtime.toolManager.deactivate({ force: 'discard' });
  runtime.store.dispatch(setActiveSketchCommand(null));
  setCam(runtime, defaultIsoCamera(runtime.store.getCamera()));
}

export function createSketchOnBasePlane(runtime: AppRuntime, plane: BasePlaneName): void {
  const doc = runtime.store.getDocument();
  const planeId = findBasePlaneId(doc, plane);
  if (!planeId) return;
  const id = runtime.nextId();
  runtime.store.dispatch(createSketchCommand({ id, planeId }));
  lookAtActiveSketch(runtime);
}

export function applyNamedCubeView(
  runtime: AppRuntime,
  face: CubeFace,
  u: number,
  v: number,
): void {
  const cam = runtime.store.getCamera();
  const named = namedViewFromCubePick(face, u, v);
  setCam(
    runtime,
    cameraForNamedView(named, cam.target, cameraDistance(cam), cam.projection, cam.zoom),
  );
}

export function applyIsoCorner(runtime: AppRuntime): void {
  setCam(runtime, defaultIsoCamera(runtime.store.getCamera()));
}

export function applyRoll(runtime: AppRuntime, sign: 1 | -1): void {
  setCam(runtime, rollCamera(runtime.store.getCamera(), sign));
}

export function applyLookAtSelection(
  runtime: AppRuntime,
  selection: {
    readonly solids: readonly LookAtSolid[];
    readonly selectedSolids: readonly LookAtSelectionRef[];
    readonly selectedPointId: NodeId | null;
    readonly outlinerSelectedNodeId: NodeId | null;
  },
): LookAtTarget {
  const target = resolveLookAtTarget({
    doc: runtime.store.getDocument(),
    ...selection,
  });
  setCam(runtime, lookAtTarget(runtime.store.getCamera(), target), true);
  return target;
}

export function applySetProjection(runtime: AppRuntime, projection: CameraProjection): void {
  setCam(runtime, setProjection(runtime.store.getCamera(), projection), false);
}

export function applyFitAll(runtime: AppRuntime): void {
  const cam = runtime.store.getCamera();
  const model = buildWorldSketchModel(runtime.store.getDocument());
  const size = runtime.getCanvasSize();
  setCam(
    runtime,
    fitCameraToSketchPoints(cam, model.frame, model.sketchPointsMm, size, CANVAS_PX_PER_MM),
  );
}

export function applyClusterZoom(runtime: AppRuntime, scaleOut: boolean): void {
  const size = runtime.getCanvasSize();
  const center = { x: size.width / 2, y: size.height / 2 };
  setCam(
    runtime,
    applyViewGestureToCamera(runtime.store.getCamera(), {
      kind: 'zoom',
      scaleFactor: scaleOut ? 1 / 1.15 : 1.15,
      center,
      modifiers: NO_MODS,
      timestampMs: 0,
    }),
    false,
  );
}

export function applyToggleProjection(runtime: AppRuntime): void {
  setCam(runtime, toggleProjection(runtime.store.getCamera()), false);
}

export function applyOrbitDrag(
  runtime: AppRuntime,
  delta: { readonly x: number; readonly y: number },
): void {
  setCam(
    runtime,
    applyViewGestureToCamera(runtime.store.getCamera(), {
      kind: 'orbit',
      delta,
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 0,
    }),
    false,
  );
}
