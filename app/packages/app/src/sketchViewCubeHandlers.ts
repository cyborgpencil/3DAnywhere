import {
  addNodeCommand,
  applyViewGestureToCamera,
  buildOppositeBasePlaneNode,
  createSketchCommand,
  findBasePlaneId,
  findOppositeBasePlaneId,
  isOppositeBasePlane,
  orbitCameraWithPointer,
  setActiveSketchCommand,
  sketchBasePlaneInfo,
  type SketchBasePlaneChoice,
  type CameraProjection,
  type CameraState,
  type InputModifiers,
  type NodeId,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import {
  applyFaceTapLock,
  applyProjectionChangeLock,
  applyToggleProjectionLock,
  cameraDistance,
  cameraForNamedView,
  defaultIsoCamera,
  fitCameraToScene,
  cameraWithProjection,
  zoomForMatchedFraming,
  cubeGrabOrbit,
  lookAtPlaneFrame,
  lookAtTarget,
  panCameraInViewPlane,
  resolveLookAtTarget,
  resolveMultiOutlinerLookAtTarget,
  rollCamera,
  type CubeFace,
  type NamedView,
  type LookAtSelectionRef,
  type LookAtSolid,
  type LookAtTarget,
  type PlaneFrame,
} from '../../features/view-cube/src/index';
import {
  buildCameraViewPlaneFrame,
  buildCreateSketchOnFaceCommands,
  buildCreateSketchOnFreePlaneCommands,
  buildCreateSketchOnViewPlaneCommands,
  type OrientedPlaneFrame,
  type SelectedFaceEvaluation,
  type WorldBoundarySegment,
} from '../../features/sketch-on-face/src/index';
import type { AppRuntime } from './runtime';
import { autoSendFinishedSketchTo2D } from './draw/drawLayersState';
import { animateCameraTo, cancelCameraAnimation } from './cameraAnimation';
import { CANVAS_PX_PER_MM, getActivePlaneFrame } from './sketchProjection';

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

/** Looks at an active sketch frame, centering on the plane origin when face-based. */
export function lookAtSketchFrame(
  camera: CameraState,
  doc: ProjectDocument,
  frame: PlaneFrame,
): CameraState {
  const sketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  const plane = sketch?.kind === 'sketch' ? doc.nodes[sketch.planeId] : undefined;
  if (plane?.kind === 'plane' && plane.source.kind === 'face') {
    const dx = camera.position.x - camera.target.x;
    const dy = camera.position.y - camera.target.y;
    const dz = camera.position.z - camera.target.z;
    const centered: CameraState = {
      ...camera,
      target: frame.origin,
      position: {
        x: frame.origin.x + dx,
        y: frame.origin.y + dy,
        z: frame.origin.z + dz,
      },
    };
    return lookAtPlaneFrame(centered, frame);
  }
  return lookAtPlaneFrame(camera, frame);
}

export function lookAtActiveSketch(runtime: AppRuntime): void {
  runtime.clearSnapTempGrid();
  const cam = cameraWithProjection(
    runtime.store.getCamera(),
    'orthographic',
    runtime.getCanvasSize(),
  );
  const doc = runtime.store.getDocument();
  setCam(runtime, lookAtSketchFrame(cam, doc, getActivePlaneFrame(doc)));
}

export function finishActiveSketch(runtime: AppRuntime): void {
  runtime.clearSnapTempGrid();
  runtime.toolManager.deactivate({ force: 'discard' });
  autoSendFinishedSketchTo2D(runtime);
  runtime.store.applyTransient(setActiveSketchCommand(null));
  setCam(runtime, defaultIsoCamera(runtime.store.getCamera()));
}

export type CreateSketchOptions = {
  readonly lookAt?: boolean | undefined;
};

/** Creates a new sketch on one of the six base planes (the three opposite sides are made on first use). */
export function createSketchOnBasePlane(
  runtime: AppRuntime,
  plane: SketchBasePlaneChoice,
  options?: CreateSketchOptions,
): void {
  autoSendFinishedSketchTo2D(runtime);
  const doc = runtime.store.getDocument();
  const id = runtime.nextId();
  if (isOppositeBasePlane(plane)) {
    const existing = findOppositeBasePlaneId(doc, plane);
    const planeId = existing ?? runtime.nextId();
    runtime.store.dispatchBatch(
      `Create sketch on ${sketchBasePlaneInfo(plane).face} plane`,
      existing
        ? [createSketchCommand({ id, planeId })]
        : [
            addNodeCommand(buildOppositeBasePlaneNode(doc, plane, planeId)),
            createSketchCommand({ id, planeId }),
          ],
    );
  } else {
    const planeId = findBasePlaneId(doc, plane);
    if (!planeId) return;
    runtime.store.dispatch(createSketchCommand({ id, planeId }));
  }
  runtime.setLockedFace(null);
  if (options?.lookAt !== false) lookAtActiveSketch(runtime);
}

/** Creates a sketch directly on an existing `PlaneNode` (`plane-03-in-outliner-and-sketch`) and optionally looks at it. */
export function createSketchOnPlaneNode(
  runtime: AppRuntime,
  planeId: NodeId,
  options?: CreateSketchOptions,
): void {
  autoSendFinishedSketchTo2D(runtime);
  const plane = runtime.store.getDocument().nodes[planeId];
  if (plane?.kind !== 'plane') return;
  const id = runtime.nextId();
  runtime.store.dispatch(createSketchCommand({ id, planeId }));
  runtime.setLockedFace(null);
  if (options?.lookAt !== false) lookAtActiveSketch(runtime);
}

/** Creates a sketch attached to a resolved planar solid face and optionally looks at it. */
export function createSketchOnFace(
  runtime: AppRuntime,
  evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>,
  worldSegments?: readonly WorldBoundarySegment[],
  options?: CreateSketchOptions,
): void {
  autoSendFinishedSketchTo2D(runtime);
  const created = buildCreateSketchOnFaceCommands(
    runtime.store.getDocument(),
    evaluation,
    runtime.nextId,
    worldSegments,
  );
  runtime.store.dispatchBatch('Create sketch on face', [...created.commands]);
  runtime.setLockedFace(null);
  if (options?.lookAt !== false) lookAtActiveSketch(runtime);
}

/** Creates a translucent View plane facing the active camera (`source.kind = 'camera'`). */
export function createSketchOnViewPlane(
  runtime: AppRuntime,
  options?: CreateSketchOptions & { readonly origin?: Vec3Mm | undefined },
): void {
  autoSendFinishedSketchTo2D(runtime);
  const doc = runtime.store.getDocument();
  const baseFrame = buildCameraViewPlaneFrame(runtime.store.getCamera());
  const frame = options?.origin ? { ...baseFrame, origin: options.origin } : baseFrame;
  const created = buildCreateSketchOnViewPlaneCommands(doc, frame, runtime.nextId);
  runtime.store.dispatchBatch('Create sketch on view plane', [...created.commands]);
  runtime.setLockedFace(null);
  if (options?.lookAt !== false) lookAtActiveSketch(runtime);
}

/** Creates a sketch on a free tangent/planar face plane (`source.kind = 'free'`). */
export function createSketchOnFreePlane(
  runtime: AppRuntime,
  frame: OrientedPlaneFrame,
  label: string,
  options?: CreateSketchOptions,
): void {
  autoSendFinishedSketchTo2D(runtime);
  const doc = runtime.store.getDocument();
  const created = buildCreateSketchOnFreePlaneCommands(doc, frame, label, runtime.nextId);
  runtime.store.dispatchBatch(`Create sketch on ${label}`, [...created.commands]);
  runtime.setLockedFace(null);
  if (options?.lookAt !== false) lookAtActiveSketch(runtime);
}

/** Edge or corner snap: keep projection, clear the face lock, animate to the named view. */
export function applyCubeSnap(runtime: AppRuntime, view: NamedView): void {
  const cam = runtime.store.getCamera();
  runtime.setLockedFace(null);
  const targetCam = cameraForNamedView(
    view,
    cam.target,
    cameraDistance(cam),
    cam.projection,
    cam.zoom,
  );
  runtime.setSnapTempGrid(view, targetCam);
  setCam(runtime, targetCam);
}

export function applyCubeFaceTap(runtime: AppRuntime, face: CubeFace): void {
  const cam = runtime.store.getCamera();
  const viewport = runtime.getCanvasSize();
  const next = applyFaceTapLock(cam, runtime.getLockedFace(), face, viewport);
  runtime.setLockedFace(next.lockedFace);
  if (!next.animated) {
    return;
  }
  runtime.setSnapTempGrid(face, next.camera);
  if (cam.projection !== next.camera.projection) {
    runtime.store.setCamera(cameraWithProjection(cam, next.camera.projection, viewport));
  }
  setCam(runtime, next.camera, true);
}

/** Keyboard standard-view snap: always animates to the ortho face view and clears any prior lock. */
export function applyStandardViewShortcut(runtime: AppRuntime, face: CubeFace): void {
  const cam = runtime.store.getCamera();
  const viewport = runtime.getCanvasSize();
  runtime.setLockedFace(null);
  const nextZoom =
    cam.projection === 'orthographic'
      ? cam.zoom
      : zoomForMatchedFraming(cam, 'orthographic', viewport);
  const targetCam = cameraForNamedView(
    face,
    cam.target,
    cameraDistance(cam),
    'orthographic',
    nextZoom,
  );
  runtime.setSnapTempGrid(face, targetCam);
  if (cam.projection !== 'orthographic') {
    runtime.store.setCamera({ ...cam, projection: 'orthographic', zoom: nextZoom });
  }
  setCam(runtime, targetCam, true);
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
    readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
  },
): LookAtTarget {
  runtime.clearSnapTempGrid();
  const target = resolveLookAtTarget({
    doc: runtime.store.getDocument(),
    ...selection,
  });
  setCam(runtime, lookAtTarget(runtime.store.getCamera(), target), true);
  return target;
}

/** Aims camera at the selected Outliner object (or average bounding-box center for groups/multi-select). */
export function applyLookAtOutlinerSelection(
  runtime: AppRuntime,
  args: {
    readonly solids: readonly LookAtSolid[];
    readonly targetSolids: readonly LookAtSolid[];
    readonly nodeIds: readonly NodeId[];
    readonly fallbackLabel?: string | undefined;
  },
): LookAtTarget {
  runtime.clearSnapTempGrid();
  const doc = runtime.store.getDocument();
  const target = resolveMultiOutlinerLookAtTarget({
    doc,
    solids: args.solids,
    targetSolids: args.targetSolids,
    nodeIds: args.nodeIds,
    fallbackLabel: args.fallbackLabel,
  }) ?? { kind: 'point', center: { x: 0, y: 0, z: 0 }, label: 'origin' };
  setCam(runtime, lookAtTarget(runtime.store.getCamera(), target), true);
  return target;
}

export function applySetProjection(runtime: AppRuntime, projection: CameraProjection): void {
  const next = applyProjectionChangeLock(
    runtime.store.getCamera(),
    runtime.getLockedFace(),
    projection,
    runtime.getCanvasSize(),
  );
  runtime.setLockedFace(next.lockedFace);
  setCam(runtime, next.camera, false);
}

export function applyFitAll(runtime: AppRuntime, solids: readonly LookAtSolid[] = []): void {
  const cam = runtime.store.getCamera();
  const doc = runtime.store.getDocument();
  const size = runtime.getCanvasSize();
  const fallbackTarget = getActivePlaneFrame(doc).origin;
  setCam(runtime, fitCameraToScene(cam, doc, solids, size, CANVAS_PX_PER_MM, fallbackTarget));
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
  const next = applyToggleProjectionLock(
    runtime.store.getCamera(),
    runtime.getLockedFace(),
    runtime.getCanvasSize(),
  );
  runtime.setLockedFace(next.lockedFace);
  setCam(runtime, next.camera, false);
}

export function applyOrbitDrag(
  runtime: AppRuntime,
  delta: { readonly x: number; readonly y: number },
): void {
  runtime.setLockedFace(null);
  runtime.clearSnapTempGrid();
  runtime.notifyInteractionPulse();
  setCam(runtime, cubeGrabOrbit(runtime.store.getCamera(), delta), false);
}

/** Blender Numpad 2/4/6/8 (15°) & Numpad 9 (180°) discrete orbit steps. */
export function applyOrbitStep(
  runtime: AppRuntime,
  dxSign: number,
  dySign: number,
  deg = 15,
): void {
  runtime.clearSnapTempGrid();
  setCam(
    runtime,
    orbitCameraWithPointer(
      runtime.store.getCamera(),
      { x: dxSign, y: dySign },
      (deg * Math.PI) / 180,
    ),
    false,
  );
}

/** Blender Ctrl+Numpad 2/4/6/8 discrete view-plane pan steps. */
export function applyPanStep(
  runtime: AppRuntime,
  dxSign: number,
  dySign: number,
  stepPx = 40,
): void {
  setCam(
    runtime,
    panCameraInViewPlane(
      runtime.store.getCamera(),
      { x: dxSign * stepPx, y: dySign * stepPx },
      CANVAS_PX_PER_MM,
    ),
    false,
  );
}
