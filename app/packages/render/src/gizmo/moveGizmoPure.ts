import { rotateVec3EulerDeg, type CameraState, type Vec3, type Vec3Mm } from '@3da/core';
import { WORLD_VIEW_FOV_DEG } from '../camera/constants';
import type { ModelSelectionRef, WorldSolidMesh } from '../scene/worldSolids';

export type GizmoAxis = 'x' | 'y' | 'z';
export type GizmoPlane = 'xy' | 'yz' | 'zx';
export type GizmoHandleId =
  | 'axis-x'
  | 'axis-y'
  | 'axis-z'
  | 'plane-xy'
  | 'plane-yz'
  | 'plane-zx'
  | 'rot-x'
  | 'rot-y'
  | 'rot-z'
  | 'center';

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
  readonly rotX: GizmoScreenPoint;
  readonly rotY: GizmoScreenPoint;
  readonly rotZ: GizmoScreenPoint;
};

export type MoveGizmoRenderState = {
  readonly pivotMm: Vec3Mm;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly zLocked?: boolean | undefined;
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
export const GIZMO_RING_RADIUS_FRAC = 0.68;
export const GIZMO_HIT_CENTER_RADIUS_PX = 13;
export const GIZMO_HIT_AXIS_RADIUS_PX = 12;
export const GIZMO_HIT_RING_RADIUS_PX = 12;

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

export function rotationAxisKey(handle: GizmoHandleId | null): GizmoAxis | null {
  if (handle === 'rot-x') return 'x';
  if (handle === 'rot-y') return 'y';
  if (handle === 'rot-z') return 'z';
  return null;
}

export function isRotationHandle(handle: GizmoHandleId | null): boolean {
  return rotationAxisKey(handle) !== null;
}

export function resolveAngleSnapDeg(mode: GizmoSnapMode, modifiers: GizmoModifiers): number | null {
  if (mode === 'off') {
    if (modifiers.ctrl) return 5;
    if (modifiers.shift) return 1;
    return null;
  }
  if (modifiers.ctrl) return null;
  if (modifiers.shift) return 1;
  return 5;
}

export function snapAngleDeg(valueDeg: number, stepDeg: number | null): number {
  if (!Number.isFinite(valueDeg)) return 0;
  const snapped =
    stepDeg !== null && stepDeg > 0
      ? Math.round(valueDeg / stepDeg) * stepDeg
      : Math.round(valueDeg * 100) / 100;
  const cleaned = Math.round(snapped * 100) / 100;
  return Object.is(cleaned, -0) ? 0 : cleaned;
}

export { rotateVec3EulerDeg };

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
  const rotAxis = rotationAxisKey(args.handle);
  if (rotAxis) {
    return projectRayOntoPlane(
      args.ray,
      args.pivotMm,
      GIZMO_AXIS_DIRS[rotAxis],
      args.camera.projection === 'perspective',
    );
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

/** Computes updated XYZ Euler angles (deg) while dragging a rotation ring handle. */
export function computeGizmoRotationDragDeg(args: {
  readonly handle: GizmoHandleId;
  readonly startRotationDeg: Vec3;
  readonly startHitWorldMm: Vec3Mm;
  readonly pivotAtDragStartMm: Vec3Mm;
  readonly currentRay: GizmoRay;
  readonly camera: CameraState;
  readonly snapDeg: number | null;
}): Vec3 {
  const axis = rotationAxisKey(args.handle);
  if (!axis) return args.startRotationDeg;
  const hit = computeGizmoHandleStartHit({
    handle: args.handle,
    ray: args.currentRay,
    pivotMm: args.pivotAtDragStartMm,
    camera: args.camera,
  });
  if (!hit) return args.startRotationDeg;
  const n = GIZMO_AXIS_DIRS[axis];
  const v0 = subVec3(args.startHitWorldMm, args.pivotAtDragStartMm);
  const v1 = subVec3(hit, args.pivotAtDragStartMm);
  if (Math.hypot(v0.x, v0.y, v0.z) < 1e-4 || Math.hypot(v1.x, v1.y, v1.z) < 1e-4) {
    return args.startRotationDeg;
  }
  const cross = {
    x: v0.y * v1.z - v0.z * v1.y,
    y: v0.z * v1.x - v0.x * v1.z,
    z: v0.x * v1.y - v0.y * v1.x,
  };
  const deltaDeg = (Math.atan2(dotVec3(cross, n), dotVec3(v0, v1)) * 180) / Math.PI;
  return {
    ...args.startRotationDeg,
    [axis]: snapAngleDeg(args.startRotationDeg[axis] + deltaDeg, args.snapDeg),
  };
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
