import type { CameraProjection, CameraState, PlaneNode, Point2D, Vec2Mm, Vec3 } from '@3da/core';

export const DEFAULT_PROJECT_PX_PER_MM = 4;
const MIN_ZOOM = 0.1;
const PERSPECTIVE_FOV_DEG = 50;

export type PlaneFrame = {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3): Vec3 {
  const len = length(v);
  if (len < 1e-9) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function roundVec(v: Vec3): Vec3 {
  return { x: round4(v.x), y: round4(v.y), z: round4(v.z) };
}

/** Orthonormal right-handed frame from a document plane node (yAxis = normal × xAxis). */
export function planeFrameFromNode(
  plane: Pick<PlaneNode, 'originMm' | 'normal' | 'xAxis'>,
): PlaneFrame {
  const xAxis = normalize(plane.xAxis);
  const normal = normalize(plane.normal);
  return {
    origin: { x: plane.originMm.x, y: plane.originMm.y, z: plane.originMm.z },
    normal,
    xAxis,
    yAxis: normalize(cross(normal, xAxis)),
  };
}

export const XY_PLANE_FRAME: PlaneFrame = planeFrameFromNode({
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
});

/** Converts a 2D sketch point on a plane into world millimetres. */
export function sketchToWorld(pt: Vec2Mm, frame: PlaneFrame): Vec3 {
  return add(frame.origin, add(scale(frame.xAxis, pt.x), scale(frame.yAxis, pt.y)));
}

/** Converts a world point into 2D sketch millimetres on a plane (rounded to 0.01 mm). */
export function worldToSketch(pt: Vec3, frame: PlaneFrame): Vec2Mm {
  const rel = sub(pt, frame.origin);
  return { x: round2(dot(rel, frame.xAxis)), y: round2(dot(rel, frame.yAxis)) };
}

export type CameraBasis = {
  readonly look: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
};

/** Orthonormal camera basis: look toward the target, right and up in the view plane. */
export function cameraBasis(camera: CameraState): CameraBasis {
  const look = normalize(sub(camera.target, camera.position));
  const right = normalize(cross(look, camera.up));
  const up = normalize(cross(right, look));
  return { look, right, up };
}

function pxPerMm(camera: CameraState, basePxPerMm = DEFAULT_PROJECT_PX_PER_MM): number {
  return basePxPerMm * Math.max(camera.zoom, MIN_ZOOM);
}

/** Pans the camera in its view plane; matches 2D computePanCamera for a Top · Ortho XY view. */
export function panCameraInViewPlane(
  camera: CameraState,
  deltaPx: Point2D,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): CameraState {
  const basis = cameraBasis(camera);
  const scaleMm = 1 / pxPerMm(camera, basePxPerMm);
  const move = add(scale(basis.right, -deltaPx.x * scaleMm), scale(basis.up, deltaPx.y * scaleMm));
  return {
    ...camera,
    position: roundVec(add(camera.position, move)),
    target: roundVec(add(camera.target, move)),
  };
}

/** Zooms around the cursor in the view plane without altering look direction or view tilt. */
export function zoomCameraAtCursor(
  camera: CameraState,
  scaleFactor: number,
  cursorPx: Point2D,
  viewport: ViewportSize,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): CameraState {
  const oldZoom = Math.max(camera.zoom, MIN_ZOOM);
  const nextZoom = clampZoom(oldZoom * scaleFactor);
  const basis = cameraBasis(camera);
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const k = 1 / oldZoom - 1 / nextZoom;
  let sxAtZoom1: number;
  let syAtZoom1: number;
  if (camera.projection === 'orthographic') {
    sxAtZoom1 = (cursorPx.x - originX) / basePxPerMm;
    syAtZoom1 = (originY - cursorPx.y) / basePxPerMm;
  } else {
    const dist = distanceToTarget(camera);
    const halfHAt1 = dist * Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180);
    const halfWAt1 = halfHAt1 * (viewport.width / Math.max(viewport.height, 1));
    sxAtZoom1 = ((cursorPx.x - originX) / Math.max(viewport.width / 2, 1)) * halfWAt1;
    syAtZoom1 = ((originY - cursorPx.y) / Math.max(viewport.height / 2, 1)) * halfHAt1;
  }
  const shift = add(scale(basis.right, sxAtZoom1 * k), scale(basis.up, syAtZoom1 * k));
  return {
    ...camera,
    zoom: nextZoom,
    target: roundVec(add(camera.target, shift)),
    position: roundVec(add(camera.position, shift)),
  };
}

/** Intersects a ray with a plane. Returns null when the ray is parallel to the plane. */
export function intersectRayPlane(origin: Vec3, dir: Vec3, frame: PlaneFrame): Vec3 | null {
  const denom = dot(dir, frame.normal);
  if (Math.abs(denom) < 1e-8) {
    return null;
  }
  const t = dot(sub(frame.origin, origin), frame.normal) / denom;
  return add(origin, scale(dir, t));
}

type ViewportSize = { readonly width: number; readonly height: number };

/**
 * Projects a canvas CSS-pixel point onto a sketch plane.
 * For a default Top · Ortho XY camera this matches `screenToSketch`.
 */
export function projectScreenToPlane(
  ptPx: Point2D,
  camera: CameraState,
  viewport: ViewportSize,
  frame: PlaneFrame,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): Vec2Mm | null {
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const basis = cameraBasis(camera);
  let hit: Vec3 | null;
  if (camera.projection === 'orthographic') {
    const sx = (ptPx.x - originX) / pxPerMm(camera, basePxPerMm);
    const sy = (originY - ptPx.y) / pxPerMm(camera, basePxPerMm);
    const origin = add(camera.target, add(scale(basis.right, sx), scale(basis.up, sy)));
    hit = intersectRayPlane(origin, basis.look, frame);
  } else {
    const dist = Math.max(length(sub(camera.position, camera.target)), 1);
    const halfH =
      (dist * Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180)) /
      Math.max(camera.zoom, MIN_ZOOM);
    const halfW = halfH * (viewport.width / Math.max(viewport.height, 1));
    const ndcX = (ptPx.x - originX) / (viewport.width / 2);
    const ndcY = (originY - ptPx.y) / (viewport.height / 2);
    const perspDir = normalize(
      add(
        basis.look,
        add(scale(basis.right, (ndcX * halfW) / dist), scale(basis.up, (ndcY * halfH) / dist)),
      ),
    );
    hit = intersectRayPlane(camera.position, perspDir, frame);
  }
  return hit ? worldToSketch(hit, frame) : null;
}

/** Projects a sketch-plane point to CSS-pixel canvas coordinates. */
export function projectPlaneToScreen(
  ptMm: Vec2Mm,
  camera: CameraState,
  viewport: ViewportSize,
  frame: PlaneFrame,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): Point2D {
  const world = sketchToWorld(ptMm, frame);
  const basis = cameraBasis(camera);
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const rel = sub(world, camera.target);
  if (camera.projection === 'orthographic') {
    const sx = dot(rel, basis.right);
    const sy = dot(rel, basis.up);
    const scalePx = pxPerMm(camera, basePxPerMm);
    return { x: originX + sx * scalePx, y: originY - sy * scalePx };
  }
  const dist = Math.max(length(sub(camera.position, camera.target)), 1);
  const camRel = sub(world, camera.position);
  const depth = dot(camRel, basis.look);
  const safeDepth = Math.abs(depth) < 1e-6 ? 1e-6 : depth;
  const halfH =
    (dist * Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180)) /
    Math.max(camera.zoom, MIN_ZOOM);
  const halfW = halfH * (viewport.width / Math.max(viewport.height, 1));
  const sx = dot(camRel, basis.right) / safeDepth;
  const sy = dot(camRel, basis.up) / safeDepth;
  return {
    x: originX + (sx * dist * (viewport.width / 2)) / Math.max(halfW, 1e-6),
    y: originY - (sy * dist * (viewport.height / 2)) / Math.max(halfH, 1e-6),
  };
}

/** Looks at a plane so camera right ≈ plane xAxis and up ≈ plane yAxis, orthographic. */
export function lookAtPlaneFrame(camera: CameraState, frame: PlaneFrame): CameraState {
  const dist = Math.max(length(sub(camera.position, camera.target)), 1);
  const make = (along: Vec3): CameraState => ({
    position: roundVec(add(camera.target, scale(along, dist))),
    target: roundVec(camera.target),
    up: roundVec(frame.yAxis),
    projection: 'orthographic',
    zoom: camera.zoom,
  });
  const alongNormal = make(frame.normal);
  const againstNormal = make(scale(frame.normal, -1));
  const score = (cam: CameraState): number => {
    const basis = cameraBasis(cam);
    return dot(basis.right, frame.xAxis) + dot(basis.up, frame.yAxis);
  };
  return score(alongNormal) >= score(againstNormal) ? alongNormal : againstNormal;
}

export const PERSPECTIVE_VERTICAL_FOV_DEG = PERSPECTIVE_FOV_DEG;

/** Frames a set of sketch points in the view, keeping the current look direction. */
export function fitCameraToSketchPoints(
  camera: CameraState,
  frame: PlaneFrame,
  points: readonly Vec2Mm[],
  viewport: { readonly width: number; readonly height: number },
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): CameraState {
  const pts = points.length > 0 ? points : [{ x: 0, y: 0 }];
  const first = pts[0] ?? { x: 0, y: 0 };
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const mid = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const span = Math.max(maxX - minX, maxY - minY, 20);
  const nextZoom = Math.min(
    100,
    Math.max(0.1, (Math.min(viewport.width, viewport.height) * 0.72) / (span * basePxPerMm)),
  );
  const worldMid = sketchToWorld(mid, frame);
  const delta = sub(worldMid, camera.target);
  return {
    ...camera,
    zoom: round4(nextZoom),
    target: roundVec(worldMid),
    position: roundVec(add(camera.position, delta)),
  };
}

const MATCH_ZOOM_MIN = 0.1;
const MATCH_ZOOM_MAX = 100;

type ViewportPx = { readonly width: number; readonly height: number };

function distanceToTarget(camera: CameraState): number {
  return Math.max(length(sub(camera.position, camera.target)), 1);
}

function clampZoom(value: number): number {
  return round4(Math.min(MATCH_ZOOM_MAX, Math.max(MATCH_ZOOM_MIN, value)));
}

/** Vertical half-height in mm visible at the camera target. */
export function visibleHalfHeightMm(
  camera: CameraState,
  viewport: ViewportPx,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): number {
  const zoom = Math.max(camera.zoom, MATCH_ZOOM_MIN);
  const height = Math.max(viewport.height, 1);
  if (camera.projection === 'orthographic') {
    return height / 2 / (zoom * basePxPerMm);
  }
  const tanHalf = Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180);
  return (distanceToTarget(camera) * tanHalf) / zoom;
}

/** Zoom that keeps the target's vertical size after switching projection. */
export function zoomForMatchedFraming(
  camera: CameraState,
  projection: CameraProjection,
  viewport: ViewportPx,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): number {
  const halfH = Math.max(visibleHalfHeightMm(camera, viewport, basePxPerMm), 1e-4);
  if (projection === 'orthographic') {
    return clampZoom(Math.max(viewport.height, 1) / (2 * halfH * basePxPerMm));
  }
  const tanHalf = Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180);
  return clampZoom((distanceToTarget(camera) * tanHalf) / halfH);
}

/** Same position, target, and up, with zoom chosen so the target stays the same size. */
export function cameraWithProjection(
  camera: CameraState,
  projection: CameraProjection,
  viewport: ViewportPx,
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): CameraState {
  if (camera.projection === projection) {
    return camera;
  }
  return {
    ...camera,
    projection,
    zoom: zoomForMatchedFraming(camera, projection, viewport, basePxPerMm),
  };
}
