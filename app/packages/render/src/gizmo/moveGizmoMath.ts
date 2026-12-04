import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { CameraState, Vec3, Vec3Mm } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import {
  GIZMO_AXIS_DIRS,
  GIZMO_HIT_AXIS_RADIUS_PX,
  GIZMO_HIT_CENTER_RADIUS_PX,
  GIZMO_PLANE_MAX_FRAC,
  GIZMO_PLANE_MIN_FRAC,
  GIZMO_PLANE_SPECS,
  addVec3,
  computeGizmoWorldLength,
  dotVec3,
  normalizeVec3,
  scaleVec3,
  subVec3,
  type GizmoHandleId,
  type GizmoRay,
  type GizmoScreenLayout,
  type GizmoScreenPoint,
} from './moveGizmoPure';

export * from './moveGizmoPure';

function threeCameraFor(
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): Camera {
  const cam = createMatchedThreeCamera(camera);
  syncThreeCamera(cam, camera, viewport);
  cam.updateMatrixWorld(true);
  return cam;
}

function projectWithCamera(
  pointMm: Vec3Mm,
  cam: Camera,
  viewport: { readonly width: number; readonly height: number },
): GizmoScreenPoint {
  const projected = new Vector3(pointMm.x, pointMm.y, pointMm.z).project(cam);
  const visible = Number.isFinite(projected.z) && projected.z >= -1 && projected.z <= 1;
  return {
    x: ((projected.x + 1) / 2) * viewport.width,
    y: ((-projected.y + 1) / 2) * viewport.height,
    visible,
    ndcZ: projected.z,
  };
}

/** Projects a 3D world point (mm) into viewport CSS pixel coordinates. */
export function projectWorldToScreen(
  pointMm: Vec3Mm,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): GizmoScreenPoint {
  return projectWithCamera(pointMm, threeCameraFor(camera, viewport), viewport);
}

/** Builds a world-space picking ray at a viewport CSS pixel coordinate. */
export function screenRayAt(
  pointerPx: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): GizmoRay {
  const cam = threeCameraFor(camera, viewport);
  const nx = viewport.width > 0 ? (pointerPx.x / viewport.width) * 2 - 1 : 0;
  const ny = viewport.height > 0 ? -(pointerPx.y / viewport.height) * 2 + 1 : 0;
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(nx, ny), cam);
  const { origin, direction } = raycaster.ray;
  return {
    origin: { x: origin.x, y: origin.y, z: origin.z },
    dir: normalizeVec3({ x: direction.x, y: direction.y, z: direction.z }),
  };
}

function pointInConvexQuad2D(
  px: number,
  py: number,
  quad: readonly [GizmoScreenPoint, GizmoScreenPoint, GizmoScreenPoint, GizmoScreenPoint],
): boolean {
  let pos = 0;
  let neg = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    if (!a || !b) return false;
    const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (cross > 0) pos += 1;
    else if (cross < 0) neg += 1;
  }
  return pos === 0 || neg === 0;
}

function distPointToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pickPlaneHandle(
  pointerPx: { readonly x: number; readonly y: number },
  pivotMm: Vec3Mm,
  worldLen: number,
  viewDir: Vec3,
  cam: Camera,
  viewport: { readonly width: number; readonly height: number },
): GizmoHandleId | null {
  let best: { id: GizmoHandleId; ndcZ: number } | null = null;
  const f0 = GIZMO_PLANE_MIN_FRAC * worldLen;
  const f1 = GIZMO_PLANE_MAX_FRAC * worldLen;
  for (const plane of ['xy', 'yz', 'zx'] as const) {
    const spec = GIZMO_PLANE_SPECS[plane];
    if (Math.abs(dotVec3(spec.normal, viewDir)) < 0.12) continue;
    const da = GIZMO_AXIS_DIRS[spec.axisA];
    const db = GIZMO_AXIS_DIRS[spec.axisB];
    const p00 = projectWithCamera(
      addVec3(pivotMm, addVec3(scaleVec3(da, f0), scaleVec3(db, f0))),
      cam,
      viewport,
    );
    const p10 = projectWithCamera(
      addVec3(pivotMm, addVec3(scaleVec3(da, f1), scaleVec3(db, f0))),
      cam,
      viewport,
    );
    const p11 = projectWithCamera(
      addVec3(pivotMm, addVec3(scaleVec3(da, f1), scaleVec3(db, f1))),
      cam,
      viewport,
    );
    const p01 = projectWithCamera(
      addVec3(pivotMm, addVec3(scaleVec3(da, f0), scaleVec3(db, f1))),
      cam,
      viewport,
    );
    if (!p00.visible || !p10.visible || !p11.visible || !p01.visible) continue;
    if (!pointInConvexQuad2D(pointerPx.x, pointerPx.y, [p00, p10, p11, p01])) continue;
    const avgZ = (p00.ndcZ + p10.ndcZ + p11.ndcZ + p01.ndcZ) / 4;
    if (best === null || avgZ < best.ndcZ) {
      best = { id: `plane-${plane}`, ndcZ: avgZ };
    }
  }
  return best?.id ?? null;
}

/** Screen-space hit-test of gizmo handles (center dot > plane squares > axis arrows). */
export function pickGizmoHandle(args: {
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly pivotMm: Vec3Mm;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): GizmoHandleId | null {
  const cam = threeCameraFor(args.camera, args.viewport);
  const center = projectWithCamera(args.pivotMm, cam, args.viewport);
  if (!center.visible) return null;
  if (
    Math.hypot(args.pointerPx.x - center.x, args.pointerPx.y - center.y) <=
    GIZMO_HIT_CENTER_RADIUS_PX
  ) {
    return 'center';
  }
  const worldLen = computeGizmoWorldLength(args.pivotMm, args.camera, args.viewport);
  const viewDir = normalizeVec3(subVec3(args.camera.position, args.camera.target));
  const planeHit = pickPlaneHandle(
    args.pointerPx,
    args.pivotMm,
    worldLen,
    viewDir,
    cam,
    args.viewport,
  );
  if (planeHit !== null) return planeHit;

  let bestAxis: { id: GizmoHandleId; dist: number } | null = null;
  for (const axis of ['x', 'y', 'z'] as const) {
    const tipWorld = addVec3(args.pivotMm, scaleVec3(GIZMO_AXIS_DIRS[axis], worldLen * 1.06));
    const tip = projectWithCamera(tipWorld, cam, args.viewport);
    if (!tip.visible || Math.hypot(tip.x - center.x, tip.y - center.y) < 4) continue;
    const dist = distPointToSegment2D(
      args.pointerPx.x,
      args.pointerPx.y,
      center.x,
      center.y,
      tip.x,
      tip.y,
    );
    if (dist <= GIZMO_HIT_AXIS_RADIUS_PX && (bestAxis === null || dist < bestAxis.dist)) {
      bestAxis = { id: `axis-${axis}`, dist };
    }
  }
  return bestAxis?.id ?? null;
}

/** Projects the gizmo's center, arrow tips, label spots, and plane handle centers to screen px. */
export function computeGizmoScreenLayout(
  pivotMm: Vec3Mm,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): GizmoScreenLayout {
  const cam = threeCameraFor(camera, viewport);
  const worldLen = computeGizmoWorldLength(pivotMm, camera, viewport);
  const planeMid = ((GIZMO_PLANE_MIN_FRAC + GIZMO_PLANE_MAX_FRAC) / 2) * worldLen;
  const pt = (v: Vec3Mm) => projectWithCamera(v, cam, viewport);
  return {
    center: pt(pivotMm),
    xTip: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.x, worldLen))),
    yTip: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.y, worldLen))),
    zTip: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.z, worldLen))),
    xLabel: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.x, worldLen * 1.18))),
    yLabel: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.y, worldLen * 1.18))),
    zLabel: pt(addVec3(pivotMm, scaleVec3(GIZMO_AXIS_DIRS.z, worldLen * 1.18))),
    planeXY: pt(addVec3(pivotMm, { x: planeMid, y: planeMid, z: 0 })),
    planeYZ: pt(addVec3(pivotMm, { x: 0, y: planeMid, z: planeMid })),
    planeZX: pt(addVec3(pivotMm, { x: planeMid, y: 0, z: planeMid })),
  };
}
