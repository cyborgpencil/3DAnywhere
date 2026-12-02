import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { CameraState, Vec3, Vec3Mm } from '@3da/core';
import {
  createMatchedThreeCamera,
  syncThreeCamera,
  WORLD_VIEW_FOV_DEG,
} from '../camera/syncThreeCamera';
import type { ModelSelectionRef, WorldSolidMesh } from '../scene/worldSolids';

export type GizmoAxis = 'x' | 'y' | 'z';
export type GizmoPlane = 'xy' | 'yz' | 'zx';
export type GizmoHandleId =
  'axis-x' | 'axis-y' | 'axis-z' | 'plane-xy' | 'plane-yz' | 'plane-zx' | 'center';

export type GizmoSnapMode = 'off' | '1mm' | 'grid';

export type GizmoModifiers = {
  readonly ctrl: boolean;
  readonly shift: boolean;
};

export type GizmoRay = {
  readonly origin: Vec3Mm;
  readonly dir: Vec3Mm;
};

export type GizmoScreenPoint = {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly ndcZ: number;
};

export type GizmoScreenLayout = {
  readonly center: GizmoScreenPoint;
  readonly xTip: GizmoScreenPoint;
  readonly yTip: GizmoScreenPoint;
  readonly zTip: GizmoScreenPoint;
  readonly xLabel: GizmoScreenPoint;
  readonly yLabel: GizmoScreenPoint;
  readonly zLabel: GizmoScreenPoint;
  readonly planeXY: GizmoScreenPoint;
  readonly planeYZ: GizmoScreenPoint;
  readonly planeZX: GizmoScreenPoint;
};

export type MoveGizmoRenderState = {
  readonly pivotMm: Vec3Mm;
  readonly deltaMm: Vec3Mm;
  readonly movingHandleIds: readonly string[];
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly snapStepMm: number | null;
};

export const GIZMO_COLORS = {
  x: 0xe5534b,
  y: 0x57ab5a,
  z: 0x539bf5,
  highlight: 0xffd166,
  center: 0xe9ecef,
  centerStroke: 0x1b1e21,
  ghost: 0x2ec4c6,
} as const;

export const GIZMO_AXIS_DIRS: Readonly<Record<GizmoAxis, Vec3>> = {
  x: { x: 1, y: 0, z: 0 },
  y: { x: 0, y: 1, z: 0 },
  z: { x: 0, y: 0, z: 1 },
};

export const GIZMO_PLANE_SPECS: Readonly<
  Record<
    GizmoPlane,
    {
      readonly axisA: GizmoAxis;
      readonly axisB: GizmoAxis;
      readonly normal: Vec3;
      readonly color: number;
    }
  >
> = {
  xy: { axisA: 'x', axisB: 'y', normal: { x: 0, y: 0, z: 1 }, color: GIZMO_COLORS.z },
  yz: { axisA: 'y', axisB: 'z', normal: { x: 1, y: 0, z: 0 }, color: GIZMO_COLORS.x },
  zx: { axisA: 'z', axisB: 'x', normal: { x: 0, y: 1, z: 0 }, color: GIZMO_COLORS.y },
};

export const GIZMO_SCREEN_LENGTH_PX = 104;
export const GIZMO_PLANE_MIN_FRAC = 0.18;
export const GIZMO_PLANE_MAX_FRAC = 0.34;
export const GIZMO_HIT_CENTER_RADIUS_PX = 13;
export const GIZMO_HIT_AXIS_RADIUS_PX = 12;

const MAX_DRAG_OFFSET_MM = 100_000;

export function addVec3(a: Vec3, b: Vec3): Vec3Mm {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3Mm {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3Mm {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function threeCameraFor(
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): Camera {
  const cam = createMatchedThreeCamera(camera);
  syncThreeCamera(cam, camera, viewport);
  cam.updateMatrixWorld(true);
  return cam;
}

/** World length (mm) that projects to `screenLengthPx` CSS px at `pivotMm`. */
export function computeGizmoWorldLength(
  pivotMm: Vec3Mm,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  screenLengthPx = GIZMO_SCREEN_LENGTH_PX,
  pxPerMm = 4,
): number {
  const zoom = Math.max(camera.zoom, 0.1);
  if (camera.projection === 'orthographic') {
    return screenLengthPx / (zoom * pxPerMm);
  }
  const viewDir = normalizeVec3(subVec3(camera.target, camera.position));
  const depth = Math.max(0.1, dotVec3(subVec3(pivotMm, camera.position), viewDir));
  const halfFovRad = (WORLD_VIEW_FOV_DEG * Math.PI) / 360;
  const worldHeight = (2 * depth * Math.tan(halfFovRad)) / zoom;
  return (worldHeight / Math.max(viewport.height, 1)) * screenLengthPx;
}

/** World AABB center of the selected solids, or null if no selected solid has vertices. */
export function computeSelectionPivot(
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[],
): Vec3Mm | null {
  const handleIds = new Set(selected.map((s) => s.handleId));
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let count = 0;
  for (const solid of solids) {
    if (!handleIds.has(solid.handleId)) continue;
    const pos = solid.mesh.positionsMm;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const x = pos[i] ?? 0;
      const y = pos[i + 1] ?? 0;
      const z = pos[i + 2] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
      count += 1;
    }
  }
  if (count === 0) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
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

/** Closest parameter t along `axisOrigin + t * axisDir` to `ray`, or null if nearly parallel. */
export function projectRayOntoAxis(
  ray: GizmoRay,
  axisOrigin: Vec3Mm,
  axisDir: Vec3,
): number | null {
  const u = normalizeVec3(axisDir);
  const d = normalizeVec3(ray.dir);
  const w0 = subVec3(axisOrigin, ray.origin);
  const b = dotVec3(u, d);
  const denom = 1 - b * b;
  if (denom < 1e-5) return null;
  const t = (b * dotVec3(d, w0) - dotVec3(u, w0)) / denom;
  return Number.isFinite(t) ? t : null;
}

/** Intersects `ray` with a plane `(planeOrigin, planeNormal)`, or null if grazing / behind camera. */
export function projectRayOntoPlane(
  ray: GizmoRay,
  planeOrigin: Vec3Mm,
  planeNormal: Vec3,
  rejectBehindOrigin = false,
): Vec3Mm | null {
  const n = normalizeVec3(planeNormal);
  const d = normalizeVec3(ray.dir);
  const denom = dotVec3(d, n);
  if (Math.abs(denom) < 1e-4) return null;
  const s = dotVec3(subVec3(planeOrigin, ray.origin), n) / denom;
  if (!Number.isFinite(s) || (rejectBehindOrigin && s < 0)) return null;
  return addVec3(ray.origin, scaleVec3(d, s));
}

/**
 * Resolves the effective snap increment (mm) from the dialog snap mode and live Ctrl/Shift keys.
 * Default is 1 mm; Ctrl toggles snapping (off when on, 1 mm when off); Shift = 0.1 mm fine.
 */
export function resolveSnapStepMm(
  mode: GizmoSnapMode,
  gridSizeMm: number,
  modifiers: GizmoModifiers,
): number | null {
  if (mode === 'off') {
    if (modifiers.ctrl) return 1;
    if (modifiers.shift) return 0.1;
    return null;
  }
  if (modifiers.ctrl) return null;
  if (modifiers.shift) return 0.1;
  return mode === 'grid' ? Math.max(0.01, gridSizeMm) : 1;
}

/** Rounds `value` to `stepMm` (or 4 decimals when free), avoiding -0 and float noise. */
export function snapScalarMm(value: number, stepMm: number | null): number {
  if (!Number.isFinite(value)) return 0;
  const snapped =
    stepMm !== null && stepMm > 0
      ? Math.round(value / stepMm) * stepMm
      : Math.round(value * 10_000) / 10_000;
  const cleaned = Math.round(snapped * 10_000) / 10_000;
  return Object.is(cleaned, -0) ? 0 : cleaned;
}

function clampCoord(value: number): number {
  return Math.max(-MAX_DRAG_OFFSET_MM, Math.min(MAX_DRAG_OFFSET_MM, value));
}

function handleAxisKey(handle: GizmoHandleId): GizmoAxis | null {
  if (handle === 'axis-x') return 'x';
  if (handle === 'axis-y') return 'y';
  if (handle === 'axis-z') return 'z';
  return null;
}

function handlePlaneKey(handle: GizmoHandleId): GizmoPlane | null {
  if (handle === 'plane-xy') return 'xy';
  if (handle === 'plane-yz') return 'yz';
  if (handle === 'plane-zx') return 'zx';
  return null;
}

/** Computes the initial world hit point on the handle's constrained axis or plane at drag start. */
export function computeGizmoHandleStartHit(args: {
  readonly handle: GizmoHandleId;
  readonly ray: GizmoRay;
  readonly pivotMm: Vec3Mm;
  readonly camera: CameraState;
}): Vec3Mm | null {
  const axis = handleAxisKey(args.handle);
  if (axis) {
    const dir = GIZMO_AXIS_DIRS[axis];
    const t = projectRayOntoAxis(args.ray, args.pivotMm, dir);
    return t === null ? null : addVec3(args.pivotMm, scaleVec3(dir, t));
  }
  const plane = handlePlaneKey(args.handle);
  const normal = plane
    ? GIZMO_PLANE_SPECS[plane].normal
    : normalizeVec3(subVec3(args.camera.position, args.camera.target));
  return projectRayOntoPlane(
    args.ray,
    args.pivotMm,
    normal,
    args.camera.projection === 'perspective',
  );
}

/** Computes the snapped total delta vector (mm) during an active gizmo handle drag. */
export function computeGizmoDragDelta(args: {
  readonly handle: GizmoHandleId;
  readonly startDeltaMm: Vec3Mm;
  readonly startHitWorldMm: Vec3Mm;
  readonly pivotAtDragStartMm: Vec3Mm;
  readonly currentRay: GizmoRay;
  readonly camera: CameraState;
  readonly snapStepMm: number | null;
}): Vec3Mm {
  const hit = computeGizmoHandleStartHit({
    handle: args.handle,
    ray: args.currentRay,
    pivotMm: args.pivotAtDragStartMm,
    camera: args.camera,
  });
  if (!hit) return args.startDeltaMm;
  const move = subVec3(hit, args.startHitWorldMm);
  const axis = handleAxisKey(args.handle);
  if (axis) {
    return {
      x:
        axis === 'x'
          ? snapScalarMm(clampCoord(args.startDeltaMm.x + move.x), args.snapStepMm)
          : args.startDeltaMm.x,
      y:
        axis === 'y'
          ? snapScalarMm(clampCoord(args.startDeltaMm.y + move.y), args.snapStepMm)
          : args.startDeltaMm.y,
      z:
        axis === 'z'
          ? snapScalarMm(clampCoord(args.startDeltaMm.z + move.z), args.snapStepMm)
          : args.startDeltaMm.z,
    };
  }
  const plane = handlePlaneKey(args.handle);
  if (plane) {
    const spec = GIZMO_PLANE_SPECS[plane];
    const active = new Set<GizmoAxis>([spec.axisA, spec.axisB]);
    return {
      x: active.has('x')
        ? snapScalarMm(clampCoord(args.startDeltaMm.x + move.x), args.snapStepMm)
        : args.startDeltaMm.x,
      y: active.has('y')
        ? snapScalarMm(clampCoord(args.startDeltaMm.y + move.y), args.snapStepMm)
        : args.startDeltaMm.y,
      z: active.has('z')
        ? snapScalarMm(clampCoord(args.startDeltaMm.z + move.z), args.snapStepMm)
        : args.startDeltaMm.z,
    };
  }
  return {
    x: snapScalarMm(clampCoord(args.startDeltaMm.x + move.x), args.snapStepMm),
    y: snapScalarMm(clampCoord(args.startDeltaMm.y + move.y), args.snapStepMm),
    z: snapScalarMm(clampCoord(args.startDeltaMm.z + move.z), args.snapStepMm),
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
