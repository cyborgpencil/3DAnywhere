import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  LineBasicMaterial,
  type Object3D,
} from 'three';

type Xyz = { readonly x: number; readonly y: number; readonly z: number };

export type GridFrame = {
  readonly origin: Xyz;
  readonly normal: Xyz;
  readonly xAxis: Xyz;
  readonly yAxis: Xyz;
};

const GRID = 0x46505a;
const GRID_MAJOR = 0x5d6a76;
const TEMP_GRID_MINOR = 0x3b6e78;
const TEMP_GRID_MAJOR = 0x4ea5b0;
const TEMP_GRID_AXIS = 0x2ec4c6;
const AXIS_X = 0xe5534b;
const AXIS_Y = 0x57ab5a;
const AXIS_Z = 0x539bf5;
const WORLD_ORIGIN_COLOR = 0xffd166;
const LOCAL_ORIGIN_COLOR = 0x2ec4c6;

export const WORLD_XY_FRAME: GridFrame = {
  origin: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
  yAxis: { x: 0, y: 1, z: 0 },
};
/** Minor lines reach this far (mm), capped to about 150 lines per side. */
const MINOR_EXTENT = 240;
/** Major lines and axes reach far past the menus and fade out toward the horizon (mm). */
const MAJOR_EXTENT = 1500;
/** Target length of one fade piece (mm), so long lines fade smoothly. */
const PIECE_MM = 30;

function pointAt(frame: GridFrame, step: number, i: number, j: number): Xyz {
  const { origin: o, xAxis: x, yAxis: y } = frame;
  return {
    x: o.x + x.x * i * step + y.x * j * step,
    y: o.y + x.y * i * step + y.y * j * step,
    z: o.z + x.z * i * step + y.z * j * step,
  };
}

function mix(a: Xyz, b: Xyz, t: number): Xyz {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Full near the origin, easing out to 0 at the extent (toward the horizon). */
function lineOpacity(distance: number, extent: number, major: boolean): number {
  const fade = Math.max(0, 1 - distance / extent) ** 1.6;
  return fade * (major ? 0.9 : 0.55);
}

function pushPiece(
  buckets: Map<number, number[]>,
  a: Xyz,
  b: Xyz,
  origin: Xyz,
  extent: number,
  major: boolean,
): void {
  const mid = mix(a, b, 0.5);
  const dist = Math.hypot(mid.x - origin.x, mid.y - origin.y, mid.z - origin.z);
  const opacity = lineOpacity(dist, extent, major);
  if (opacity < 0.04) return;
  const key = Math.round(opacity * 10) / 10;
  const list = buckets.get(key) ?? [];
  list.push(a.x, a.y, a.z, b.x, b.y, b.z);
  buckets.set(key, list);
}

function addBuckets(scene: Object3D, buckets: Map<number, number[]>, color: number): void {
  for (const [opacity, positions] of buckets) {
    if (positions.length < 6) continue;
    const geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
    scene.add(
      new LineSegments(
        geom,
        new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      ),
    );
  }
}

function splitLine(
  buckets: Map<number, number[]>,
  a: Xyz,
  b: Xyz,
  origin: Xyz,
  extent: number,
  major: boolean,
): void {
  const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const pieces = Math.max(8, Math.ceil(length / PIECE_MM));
  for (let k = 0; k < pieces; k += 1) {
    pushPiece(buckets, mix(a, b, k / pieces), mix(a, b, (k + 1) / pieces), origin, extent, major);
  }
}

function addLines(
  buckets: Map<number, number[]>,
  frame: GridFrame,
  spacing: number,
  extent: number,
  major: boolean,
  skip: (i: number) => boolean,
): void {
  const n = Math.floor(extent / spacing);
  for (let i = -n; i <= n; i += 1) {
    if (skip(i)) continue;
    splitLine(
      buckets,
      pointAt(frame, spacing, i, -n),
      pointAt(frame, spacing, i, n),
      frame.origin,
      extent,
      major,
    );
    splitLine(
      buckets,
      pointAt(frame, spacing, -n, i),
      pointAt(frame, spacing, n, i),
      frame.origin,
      extent,
      major,
    );
  }
}

function isMovedOrTiltedFrame(frame: GridFrame): boolean {
  const originDiff = Math.hypot(frame.origin.x, frame.origin.y, frame.origin.z) > 1e-4;
  const normalDiff = Math.hypot(frame.normal.x, frame.normal.y, frame.normal.z - 1) > 1e-4;
  return originDiff || normalDiff;
}

function addWorldOriginMarker(scene: Object3D): void {
  const r = 4.2;
  const segs = 24;
  const positions: number[] = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (Math.PI * 2 * i) / segs;
    const a1 = (Math.PI * 2 * (i + 1)) / segs;
    positions.push(Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r, 0);
  }
  const ringGeom = new BufferGeometry();
  ringGeom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const marker = new LineSegments(
    ringGeom,
    new LineBasicMaterial({
      color: WORLD_ORIGIN_COLOR,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  marker.name = 'world-origin-marker';
  scene.add(marker);

  const zGeom = new BufferGeometry();
  zGeom.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 12], 3));
  const zStub = new LineSegments(
    zGeom,
    new LineBasicMaterial({ color: AXIS_Z, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  zStub.name = 'world-origin-z-stub';
  scene.add(zStub);
}

function addLocalSketchOriginCrosshair(scene: Object3D, frame: GridFrame): void {
  const s = 6;
  const xA = pointAt(frame, s, -1, 0);
  const xB = pointAt(frame, s, 1, 0);
  const yA = pointAt(frame, s, 0, -1);
  const yB = pointAt(frame, s, 0, 1);
  const geom = new BufferGeometry();
  geom.setAttribute(
    'position',
    new Float32BufferAttribute(
      [xA.x, xA.y, xA.z, xB.x, xB.y, xB.z, yA.x, yA.y, yA.z, yB.x, yB.y, yB.z],
      3,
    ),
  );
  const cross = new LineSegments(
    geom,
    new LineBasicMaterial({
      color: LOCAL_ORIGIN_COLOR,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  cross.name = 'local-sketch-origin';
  scene.add(cross);
}

function unitVec(v: Xyz): Xyz {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** True when two grid frames share the same infinite plane (parallel normals and coplanar origins). */
export function areGridFramesCoplanar(a: GridFrame, b: GridFrame): boolean {
  const na = unitVec(a.normal);
  const nb = unitVec(b.normal);
  const normalDot = Math.abs(na.x * nb.x + na.y * nb.y + na.z * nb.z);
  if (normalDot <= 0.999) return false;
  const dx = b.origin.x - a.origin.x;
  const dy = b.origin.y - a.origin.y;
  const dz = b.origin.z - a.origin.z;
  const planeDist = Math.abs(dx * na.x + dy * na.y + dz * na.z);
  return planeDist < 1e-3;
}

/** Renders the subtle cool-cyan temporary snap reference grid aligned to a snapped View Cube plane. */
export function addTempSnapGrid(scene: Object3D, frame: GridFrame, gridSizeMm: number): void {
  const group = new Group();
  group.name = 'view-snap-temp-grid';
  const step = gridSizeMm > 0 ? gridSizeMm : 5;
  const minorExtent = Math.min(MINOR_EXTENT, step * 150);
  const minor = new Map<number, number[]>();
  const major = new Map<number, number[]>();
  addLines(
    minor,
    frame,
    step,
    minorExtent,
    false,
    (i) => i === 0 || Math.abs(i * step) % 50 < 0.001,
  );
  addLines(major, frame, 50, MAJOR_EXTENT, true, (i) => i === 0);
  addBuckets(group, minor, TEMP_GRID_MINOR);
  addBuckets(group, major, TEMP_GRID_MAJOR);

  const n = Math.floor(MAJOR_EXTENT / 50);
  const crossAxes = new Map<number, number[]>();
  splitLine(
    crossAxes,
    pointAt(frame, 50, -n, 0),
    pointAt(frame, 50, n, 0),
    frame.origin,
    MAJOR_EXTENT,
    false,
  );
  splitLine(
    crossAxes,
    pointAt(frame, 50, 0, -n),
    pointAt(frame, 50, 0, n),
    frame.origin,
    MAJOR_EXTENT,
    false,
  );
  addBuckets(group, crossAxes, TEMP_GRID_AXIS);
  scene.add(group);
}

/**
 * Sketch-plane grid that fades out with distance. World red +X, green +Y axes, and gold Origin
 * marker stay stationary at world `(0, 0, 0)` even when the active sketch plane translates or
 * rotates (`Q-SP10`). Moved/tilted planes draw a faint local `(0, 0)` crosshair on `frame.origin`.
 */
export function addFadingGrid(
  scene: Object3D,
  frame: GridFrame,
  gridSizeMm: number,
  options?: {
    readonly showGridLines?: boolean | undefined;
    readonly tempSnapGrid?: GridFrame | null | undefined;
  },
): void {
  const tempGrid = options?.tempSnapGrid ?? null;
  const coplanarWithTemp = Boolean(tempGrid && areGridFramesCoplanar(frame, tempGrid));
  if (options?.showGridLines !== false && !coplanarWithTemp) {
    const step = gridSizeMm > 0 ? gridSizeMm : 5;
    const minorExtent = Math.min(MINOR_EXTENT, step * 150);
    const minor = new Map<number, number[]>();
    const major = new Map<number, number[]>();
    addLines(
      minor,
      frame,
      step,
      minorExtent,
      false,
      (i) => i === 0 || Math.abs(i * step) % 50 < 0.001,
    );
    addLines(major, frame, 50, MAJOR_EXTENT, true, (i) => i === 0);
    addBuckets(scene, minor, GRID);
    addBuckets(scene, major, GRID_MAJOR);
  }
  if (tempGrid) {
    addTempSnapGrid(scene, tempGrid, gridSizeMm);
  }
  const n = Math.floor(MAJOR_EXTENT / 50);
  const xAxis = new Map<number, number[]>();
  const yAxis = new Map<number, number[]>();
  splitLine(
    xAxis,
    pointAt(WORLD_XY_FRAME, 50, -n, 0),
    pointAt(WORLD_XY_FRAME, 50, n, 0),
    WORLD_XY_FRAME.origin,
    MAJOR_EXTENT,
    true,
  );
  splitLine(
    yAxis,
    pointAt(WORLD_XY_FRAME, 50, 0, -n),
    pointAt(WORLD_XY_FRAME, 50, 0, n),
    WORLD_XY_FRAME.origin,
    MAJOR_EXTENT,
    true,
  );
  addBuckets(scene, xAxis, AXIS_X);
  addBuckets(scene, yAxis, AXIS_Y);
  addWorldOriginMarker(scene);
  if (isMovedOrTiltedFrame(frame)) {
    addLocalSketchOriginCrosshair(scene, frame);
  }
}
