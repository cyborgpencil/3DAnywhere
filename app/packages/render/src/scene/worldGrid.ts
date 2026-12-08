import {
  BufferGeometry,
  Float32BufferAttribute,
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

const GRID = 0x3a4148;
const GRID_MAJOR = 0x4c565e;
const AXIS_X = 0xe5534b;
const AXIS_Y = 0x57ab5a;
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

/**
 * Sketch-plane grid that fades out with distance. Minor lines stay near the work; major
 * lines (every 50 mm) and the axes run on behind the menus and fade toward the horizon.
 * No ground disc.
 */
export function addFadingGrid(
  scene: Object3D,
  frame: GridFrame,
  gridSizeMm: number,
  options?: { readonly showGridLines?: boolean | undefined },
): void {
  if (options?.showGridLines !== false) {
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
  const n = Math.floor(MAJOR_EXTENT / 50);
  const xAxis = new Map<number, number[]>();
  const yAxis = new Map<number, number[]>();
  splitLine(
    xAxis,
    pointAt(frame, 50, -n, 0),
    pointAt(frame, 50, n, 0),
    frame.origin,
    MAJOR_EXTENT,
    true,
  );
  splitLine(
    yAxis,
    pointAt(frame, 50, 0, -n),
    pointAt(frame, 50, 0, n),
    frame.origin,
    MAJOR_EXTENT,
    true,
  );
  addBuckets(scene, xAxis, AXIS_X);
  addBuckets(scene, yAxis, AXIS_Y);
}
