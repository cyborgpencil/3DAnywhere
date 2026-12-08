import type { Vec3, Vec3Mm } from '@3da/core';
import type { FacePlane } from './types';

/** Normal angle tolerance for matching a picked planar face to a tagged feature face (rad). */
export const FACE_NORMAL_TOL_RAD = 1e-6;

/** Plane offset tolerance for matching a picked planar face to a tagged feature face (mm). */
export const FACE_OFFSET_TOL_MM = 1e-4;

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

/** Deterministic right-handed local X axis on a face plane from its unit normal. */
export function computeFaceXAxis(normal: Vec3): Vec3 {
  const n = normalizeVec3(normal);
  const horiz = crossVec3({ x: 0, y: 0, z: 1 }, n);
  if (Math.hypot(horiz.x, horiz.y, horiz.z) > 1e-6) {
    return normalizeVec3(horiz);
  }
  return { x: 1, y: 0, z: 0 };
}

/** Shifts a face plane origin by a world translation delta. */
export function translateFacePlane(plane: FacePlane, deltaMm: Vec3Mm): FacePlane {
  return {
    ...plane,
    originMm: {
      x: plane.originMm.x + deltaMm.x,
      y: plane.originMm.y + deltaMm.y,
      z: plane.originMm.z + deltaMm.z,
    },
  };
}

/** True when two oriented planes share normal within `normalTolRad` and offset within `offsetTolMm`. */
export function planesMatch(
  a: FacePlane,
  b: FacePlane,
  normalTolRad = FACE_NORMAL_TOL_RAD,
  offsetTolMm = FACE_OFFSET_TOL_MM,
): boolean {
  const nA = normalizeVec3(a.normal);
  const nB = normalizeVec3(b.normal);
  const c = crossVec3(nA, nB);
  const angle = Math.atan2(Math.hypot(c.x, c.y, c.z), dotVec3(nA, nB));
  if (angle > normalTolRad) {
    return false;
  }
  const offset = Math.abs(dotVec3(subVec3(a.originMm, b.originMm), nB));
  return offset <= offsetTolMm;
}

function directionFaceWord(normal: Vec3): string | null {
  const n = normalizeVec3(normal);
  if (n.z > 0.999) return 'top face';
  if (n.z < -0.999) return 'bottom face';
  if (n.y < -0.999) return 'front face';
  if (n.y > 0.999) return 'back face';
  if (n.x > 0.999) return 'right face';
  if (n.x < -0.999) return 'left face';
  return null;
}

/** Human-readable face label, e.g. `Extrude 1 · top face`. */
export function formatFaceRoleLabel(role: string, featureName: string, plane?: FacePlane): string {
  const dirWord = plane ? directionFaceWord(plane.normal) : null;
  if (dirWord !== null) {
    return `${featureName} · ${dirWord}`;
  }
  if (role === 'cap:end') return `${featureName} · end face`;
  if (role === 'cap:start') return `${featureName} · start face`;
  return `${featureName} · side face`;
}

export type OrientedPlaneFrame = {
  readonly origin: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

/**
 * Builds an origin-centered translucent plane facing the active camera (`Q-SP3`, `source.kind = 'camera'`).
 * Normal points from target toward camera; xAxis/yAxis match camera right/up.
 */
export function buildCameraViewPlaneFrame(camera: {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
}): OrientedPlaneFrame {
  const normal = normalizeVec3(subVec3(camera.position, camera.target));
  const rawRight = crossVec3(camera.up, normal);
  const fallback = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const xAxis =
    Math.hypot(rawRight.x, rawRight.y, rawRight.z) > 1e-6
      ? normalizeVec3(rawRight)
      : normalizeVec3(crossVec3(fallback, normal));
  const yAxis = normalizeVec3(crossVec3(normal, xAxis));
  return { origin: { x: 0, y: 0, z: 0 }, normal, xAxis, yAxis };
}

export type PickablePlaneQuad = {
  readonly id: string;
  readonly frame: OrientedPlaneFrame;
  readonly sizeMm: number;
};

/** Pure ray-quad intersection against oriented 3D plane squares; returns closest hit id or null. */
export function pickPlanePreviewQuad(
  ray: { readonly origin: Vec3; readonly dir: Vec3 },
  quads: readonly PickablePlaneQuad[],
): string | null {
  let bestId: string | null = null;
  let bestT = Infinity;
  for (const quad of quads) {
    const denom = dotVec3(ray.dir, quad.frame.normal);
    if (Math.abs(denom) < 1e-4) continue;
    const t = dotVec3(subVec3(quad.frame.origin, ray.origin), quad.frame.normal) / denom;
    if (t <= 0 || t >= bestT) continue;
    const hit = addVec3(ray.origin, scaleVec3(ray.dir, t));
    const rel = subVec3(hit, quad.frame.origin);
    const half = quad.sizeMm / 2;
    const u = dotVec3(rel, quad.frame.xAxis);
    const v = dotVec3(rel, quad.frame.yAxis);
    if (Math.abs(u) <= half && Math.abs(v) <= half) {
      bestT = t;
      bestId = quad.id;
    }
  }
  return bestId;
}
