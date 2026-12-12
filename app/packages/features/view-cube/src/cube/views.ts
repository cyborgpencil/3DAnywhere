import type { CameraProjection, CameraState, Vec3 } from '@3da/core';
import { createDefaultCamera } from '@3da/core';

export type AppViewMode = 'sketch' | '3d-view';

export type SketchPlaneId = 'xy' | 'xz' | 'yz';

export type NamedView =
  | 'top'
  | 'bottom'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'iso-ne'
  | 'iso-nw'
  | 'iso-se'
  | 'iso-sw'
  | 'iso-bottom-ne'
  | 'iso-bottom-nw'
  | 'iso-bottom-se'
  | 'iso-bottom-sw'
  | 'edge-top-front'
  | 'edge-top-back'
  | 'edge-top-left'
  | 'edge-top-right'
  | 'edge-bottom-front'
  | 'edge-bottom-back'
  | 'edge-bottom-left'
  | 'edge-bottom-right'
  | 'edge-front-left'
  | 'edge-front-right'
  | 'edge-back-left'
  | 'edge-back-right';

export type CubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

const DEFAULT_DISTANCE = 200;
// Match only exact face-on views (no automatic drag/orbit view snapping).
const NORMAL_ALIGN_COS = Math.cos((0.25 * Math.PI) / 180);
const EXACT_UNIT_TOL = 1e-4;

export const SKETCH_PLANE_NORMALS: Readonly<Record<SketchPlaneId, Vec3>> = {
  xy: { x: 0, y: 0, z: 1 },
  xz: { x: 0, y: 1, z: 0 },
  yz: { x: 1, y: 0, z: 0 },
};

export const SKETCH_PLANE_UPS: Readonly<Record<SketchPlaneId, Vec3>> = {
  xy: { x: 0, y: 1, z: 0 },
  xz: { x: 0, y: 0, z: 1 },
  yz: { x: 0, y: 0, z: 1 },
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

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function roundVec(v: Vec3): Vec3 {
  return {
    x: Math.round(v.x * 10_000) / 10_000,
    y: Math.round(v.y * 10_000) / 10_000,
    z: Math.round(v.z * 10_000) / 10_000,
  };
}

/** Unit look direction from the camera toward its target. */
export function cameraLookDir(camera: CameraState): Vec3 {
  return normalize(sub(camera.target, camera.position));
}

/** Distance from the camera position to its target. */
export function cameraDistance(camera: CameraState): number {
  return Math.max(length(sub(camera.position, camera.target)), 1);
}

const FACE_DIRS: Readonly<Record<CubeFace, Vec3>> = {
  top: { x: 0, y: 0, z: 1 },
  bottom: { x: 0, y: 0, z: -1 },
  front: { x: 0, y: -1, z: 0 },
  back: { x: 0, y: 1, z: 0 },
  right: { x: 1, y: 0, z: 0 },
  left: { x: -1, y: 0, z: 0 },
};

const FACE_UPS: Readonly<Record<CubeFace, Vec3>> = {
  top: { x: 0, y: 1, z: 0 },
  bottom: { x: 0, y: -1, z: 0 },
  front: { x: 0, y: 0, z: 1 },
  back: { x: 0, y: 0, z: 1 },
  right: { x: 0, y: 0, z: 1 },
  left: { x: 0, y: 0, z: 1 },
};

const NAMED_VIEW_DIRS: Readonly<Record<NamedView, Vec3>> = {
  top: FACE_DIRS.top,
  bottom: FACE_DIRS.bottom,
  front: FACE_DIRS.front,
  back: FACE_DIRS.back,
  left: FACE_DIRS.left,
  right: FACE_DIRS.right,
  'iso-ne': normalize({ x: 1, y: 1, z: 1 }),
  'iso-nw': normalize({ x: -1, y: 1, z: 1 }),
  'iso-se': normalize({ x: 1, y: -1, z: 1 }),
  'iso-sw': normalize({ x: -1, y: -1, z: 1 }),
  'iso-bottom-ne': normalize({ x: 1, y: 1, z: -1 }),
  'iso-bottom-nw': normalize({ x: -1, y: 1, z: -1 }),
  'iso-bottom-se': normalize({ x: 1, y: -1, z: -1 }),
  'iso-bottom-sw': normalize({ x: -1, y: -1, z: -1 }),
  'edge-top-front': normalize({ x: 0, y: -1, z: 1 }),
  'edge-top-back': normalize({ x: 0, y: 1, z: 1 }),
  'edge-top-left': normalize({ x: -1, y: 0, z: 1 }),
  'edge-top-right': normalize({ x: 1, y: 0, z: 1 }),
  'edge-bottom-front': normalize({ x: 0, y: -1, z: -1 }),
  'edge-bottom-back': normalize({ x: 0, y: 1, z: -1 }),
  'edge-bottom-left': normalize({ x: -1, y: 0, z: -1 }),
  'edge-bottom-right': normalize({ x: 1, y: 0, z: -1 }),
  'edge-front-left': normalize({ x: -1, y: -1, z: 0 }),
  'edge-front-right': normalize({ x: 1, y: -1, z: 0 }),
  'edge-back-left': normalize({ x: -1, y: 1, z: 0 }),
  'edge-back-right': normalize({ x: 1, y: 1, z: 0 }),
};

export const ALL_NAMED_VIEWS: readonly NamedView[] = Object.keys(NAMED_VIEW_DIRS) as NamedView[];

function upForDirection(dir: Vec3): Vec3 {
  const worldUp = Math.abs(dir.z) > 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  const right = normalize({
    x: worldUp.y * dir.z - worldUp.z * dir.y,
    y: worldUp.z * dir.x - worldUp.x * dir.z,
    z: worldUp.x * dir.y - worldUp.y * dir.x,
  });
  return normalize({
    x: dir.y * right.z - dir.z * right.y,
    y: dir.z * right.x - dir.x * right.z,
    z: dir.x * right.y - dir.y * right.x,
  });
}

/** Builds an orthographic or perspective camera looking from `dir` toward `target`. */
export function cameraFromDirection(
  dir: Vec3,
  target: Vec3,
  distance: number,
  projection: CameraProjection,
  zoom: number,
  up?: Vec3,
): CameraState {
  const unit = normalize(dir);
  const pos = add(target, scale(unit, distance));
  return {
    position: roundVec(pos),
    target: roundVec(target),
    up: roundVec(up ? normalize(up) : upForDirection(unit)),
    projection,
    zoom,
  };
}

/** Named standard views used by the view cube (face, 45° edge, and iso corner). */
export function cameraForNamedView(
  view: NamedView,
  target: Vec3 = { x: 0, y: 0, z: 0 },
  distance = DEFAULT_DISTANCE,
  projection: CameraProjection = 'orthographic',
  zoom = 1,
): CameraState {
  const dir = NAMED_VIEW_DIRS[view];
  const up = view === 'top' || view === 'bottom' ? FACE_UPS[view] : upForDirection(dir);
  return cameraFromDirection(dir, target, distance, projection, zoom, up);
}

/** True only when the camera looks straight along the XY sketch-plane normal (within 0.25°) in Ortho. */
export function isSketchNormalView(camera: CameraState, planeNormal: Vec3): boolean {
  if (camera.projection !== 'orthographic') {
    return false;
  }
  const look = cameraLookDir(camera);
  const n = normalize(planeNormal);
  return Math.abs(dot(look, n)) >= NORMAL_ALIGN_COS;
}

/** True only for an unrolled Top · Ortho XY view matching the 2D screenToSketch fast path. */
export function isExactXyTopOrtho(camera: CameraState): boolean {
  if (camera.projection !== 'orthographic') {
    return false;
  }
  const look = cameraLookDir(camera);
  const up = normalize(camera.up);
  return (
    Math.abs(look.x) <= EXACT_UNIT_TOL &&
    Math.abs(look.y) <= EXACT_UNIT_TOL &&
    look.z <= -1 + EXACT_UNIT_TOL &&
    Math.abs(up.x) <= EXACT_UNIT_TOL &&
    up.y >= 1 - EXACT_UNIT_TOL &&
    Math.abs(up.z) <= EXACT_UNIT_TOL
  );
}

/** Sketch vs 3D-view mode derived from the camera and the active sketch plane normal. */
export function viewModeFromCamera(camera: CameraState, planeNormal: Vec3): AppViewMode {
  return isSketchNormalView(camera, planeNormal) ? 'sketch' : '3d-view';
}

/** Snaps the camera to look along the sketch-plane normal (Ortho). */
export function lookAtSketchPlane(camera: CameraState, planeId: SketchPlaneId): CameraState {
  const normal = SKETCH_PLANE_NORMALS[planeId];
  const up = SKETCH_PLANE_UPS[planeId];
  return cameraFromDirection(
    normal,
    camera.target,
    cameraDistance(camera),
    'orthographic',
    camera.zoom,
    up,
  );
}

/** Returns the default Home camera (Top · Ortho on the XY plane). */
export function homeCamera(): CameraState {
  return createDefaultCamera();
}

/** Sets perspective / orthographic projection explicitly. */
export function setProjection(camera: CameraState, projection: CameraProjection): CameraState {
  if (camera.projection === projection) {
    return camera;
  }
  return { ...camera, projection };
}

/** Toggles perspective / orthographic. Switching to perspective from a sketch-normal view leaves sketch mode. */
export function toggleProjection(camera: CameraState): CameraState {
  return setProjection(
    camera,
    camera.projection === 'orthographic' ? 'perspective' : 'orthographic',
  );
}

/** Rolls the camera 90° around the look axis (positive is clockwise on screen). */
export function rollCamera(camera: CameraState, sign: 1 | -1): CameraState {
  const look = cameraLookDir(camera);
  const angle = sign * (Math.PI / 2);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const u = camera.up;
  const k = look;
  // Rodrigues rotation of `up` around `look`.
  const crossed = {
    x: k.y * u.z - k.z * u.y,
    y: k.z * u.x - k.x * u.z,
    z: k.x * u.y - k.y * u.x,
  };
  const dotted = dot(k, u);
  const nextUp = {
    x: u.x * c + crossed.x * s + k.x * dotted * (1 - c),
    y: u.y * c + crossed.y * s + k.y * dotted * (1 - c),
    z: u.z * c + crossed.z * s + k.z * dotted * (1 - c),
  };
  return { ...camera, up: roundVec(normalize(nextUp)) };
}

const VIEW_LABELS: Readonly<Record<NamedView, string>> = {
  top: 'Top',
  bottom: 'Bottom',
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  'iso-ne': 'Iso',
  'iso-nw': 'Iso',
  'iso-se': 'Iso',
  'iso-sw': 'Iso',
  'iso-bottom-ne': 'Iso',
  'iso-bottom-nw': 'Iso',
  'iso-bottom-se': 'Iso',
  'iso-bottom-sw': 'Iso',
  'edge-top-front': 'Top-Front',
  'edge-top-back': 'Top-Back',
  'edge-top-left': 'Top-Left',
  'edge-top-right': 'Top-Right',
  'edge-bottom-front': 'Bottom-Front',
  'edge-bottom-back': 'Bottom-Back',
  'edge-bottom-left': 'Bottom-Left',
  'edge-bottom-right': 'Bottom-Right',
  'edge-front-left': 'Front-Left',
  'edge-front-right': 'Front-Right',
  'edge-back-left': 'Back-Left',
  'edge-back-right': 'Back-Right',
};

/** Finds the named view whose direction best matches the current camera look. */
export function classifyNamedView(camera: CameraState): NamedView {
  const lookFrom = normalize(sub(camera.position, camera.target));
  let best: NamedView = 'top';
  let bestDot = -Infinity;
  (Object.keys(NAMED_VIEW_DIRS) as NamedView[]).forEach((name) => {
    const d = dot(lookFrom, normalize(NAMED_VIEW_DIRS[name]));
    if (d > bestDot) {
      bestDot = d;
      best = name;
    }
  });
  return best;
}

/** Short status-pill view label, e.g. "Top · Ortho" or "Iso · Persp". */
export function formatViewLabel(camera: CameraState): string {
  const name = VIEW_LABELS[classifyNamedView(camera)];
  const proj = camera.projection === 'orthographic' ? 'Ortho' : 'Persp';
  return `${name} · ${proj}`;
}

const OPPOSITE_CUBE_FACE: Readonly<Record<CubeFace, CubeFace>> = {
  top: 'bottom',
  bottom: 'top',
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
};

export type CubePickResult =
  | { readonly kind: 'lock'; readonly face: CubeFace }
  | { readonly kind: 'snap'; readonly view: NamedView };

export function isCubeFace(view: NamedView): view is CubeFace {
  return (
    view === 'top' ||
    view === 'bottom' ||
    view === 'front' ||
    view === 'back' ||
    view === 'left' ||
    view === 'right'
  );
}

/** Face centre locks that face (Shift picks the opposite). An edge or corner snaps without locking. */
export function cubePickFromUv(
  face: CubeFace,
  u: number,
  v: number,
  shiftKey: boolean,
): CubePickResult {
  const view = namedViewFromCubePick(face, u, v);
  if (!isCubeFace(view)) return { kind: 'snap', view };
  return { kind: 'lock', face: shiftKey ? OPPOSITE_CUBE_FACE[view] : view };
}

/**
 * Maps a click on a cube face (u,v in 0..1, origin at the face's bottom-left
 * in the face's own UV) to a named view: center = face, edge band = 45°,
 * corner = iso.
 */
export function namedViewFromCubePick(face: CubeFace, u: number, v: number): NamedView {
  const EDGE = 0.22;
  const nearLeft = u <= EDGE;
  const nearRight = u >= 1 - EDGE;
  const nearBottom = v <= EDGE;
  const nearTop = v >= 1 - EDGE;
  const col = nearLeft ? 'min' : nearRight ? 'max' : 'mid';
  const row = nearBottom ? 'min' : nearTop ? 'max' : 'mid';
  if (col === 'mid' && row === 'mid') {
    return face;
  }
  return resolveEdgeOrCorner(face, col, row);
}

function resolveEdgeOrCorner(
  face: CubeFace,
  col: 'min' | 'mid' | 'max',
  row: 'min' | 'mid' | 'max',
): NamedView {
  const neighbors = faceNeighbors(face);
  const horiz = col === 'min' ? neighbors.left : col === 'max' ? neighbors.right : null;
  const vert = row === 'min' ? neighbors.bottom : row === 'max' ? neighbors.top : null;
  if (horiz && vert) {
    return isoFromFaces(face, horiz, vert);
  }
  if (horiz) {
    return edgeFromFaces(face, horiz);
  }
  if (vert) {
    return edgeFromFaces(face, vert);
  }
  return face;
}

function faceNeighbors(face: CubeFace): {
  readonly top: CubeFace;
  readonly bottom: CubeFace;
  readonly left: CubeFace;
  readonly right: CubeFace;
} {
  switch (face) {
    case 'top':
      return { top: 'back', bottom: 'front', left: 'left', right: 'right' };
    case 'bottom':
      return { top: 'front', bottom: 'back', left: 'left', right: 'right' };
    case 'front':
      return { top: 'top', bottom: 'bottom', left: 'left', right: 'right' };
    case 'back':
      return { top: 'top', bottom: 'bottom', left: 'right', right: 'left' };
    case 'right':
      return { top: 'top', bottom: 'bottom', left: 'front', right: 'back' };
    case 'left':
      return { top: 'top', bottom: 'bottom', left: 'back', right: 'front' };
  }
}

function edgeFromFaces(a: CubeFace, b: CubeFace): NamedView {
  const key = [a, b].sort().join('+');
  const map: Record<string, NamedView> = {
    'front+top': 'edge-top-front',
    'back+top': 'edge-top-back',
    'left+top': 'edge-top-left',
    'right+top': 'edge-top-right',
    'bottom+front': 'edge-bottom-front',
    'back+bottom': 'edge-bottom-back',
    'bottom+left': 'edge-bottom-left',
    'bottom+right': 'edge-bottom-right',
    'front+left': 'edge-front-left',
    'front+right': 'edge-front-right',
    'back+left': 'edge-back-left',
    'back+right': 'edge-back-right',
  };
  return map[key] ?? a;
}

function isoFromFaces(a: CubeFace, b: CubeFace, c: CubeFace): NamedView {
  const xs = [a, b, c];
  const has = (f: CubeFace) => xs.includes(f);
  const bottom = has('bottom');
  const north = has('back');
  const east = has('right');
  if (bottom) {
    if (north && east) return 'iso-bottom-ne';
    if (north && !east) return 'iso-bottom-nw';
    if (!north && east) return 'iso-bottom-se';
    return 'iso-bottom-sw';
  }
  if (north && east) return 'iso-ne';
  if (north && !east) return 'iso-nw';
  if (!north && east) return 'iso-se';
  return 'iso-sw';
}

/** Default 3D-view camera when entering 3D / Part view from Sketch (FRONT, RIGHT, TOP visible). */
export function defaultIsoCamera(camera: CameraState): CameraState {
  return cameraForNamedView(
    'iso-se',
    camera.target,
    cameraDistance(camera),
    camera.projection,
    camera.zoom,
  );
}
