import {
  BufferGeometry,
  Float32BufferAttribute,
  LineSegments,
  LineBasicMaterial,
  type Scene,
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
const PIECES = 8;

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

/** 0 at the origin, fading out by about 80% of the grid extent (mockup curve). */
function lineOpacity(distance: number, extent: number, major: boolean): number {
  const fade = Math.max(0, 1 - (distance / extent) * 1.25);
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

function addBuckets(scene: Scene, buckets: Map<number, number[]>, color: number): void {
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
  for (let k = 0; k < PIECES; k += 1) {
    pushPiece(buckets, mix(a, b, k / PIECES), mix(a, b, (k + 1) / PIECES), origin, extent, major);
  }
}

/** Sketch-plane grid that fades out with distance. No ground disc. */
export function addFadingGrid(scene: Scene, frame: GridFrame, gridSizeMm: number): void {
  const extent = 120;
  const step = gridSizeMm > 0 ? gridSizeMm : 5;
  const nSteps = Math.ceil(extent / step);
  const minor = new Map<number, number[]>();
  const major = new Map<number, number[]>();
  for (let i = -nSteps; i <= nSteps; i += 1) {
    if (i === 0) continue;
    const onMajor = Math.abs(i * step) % 50 < 0.001;
    const buckets = onMajor ? major : minor;
    splitLine(
      buckets,
      pointAt(frame, step, i, -nSteps),
      pointAt(frame, step, i, nSteps),
      frame.origin,
      extent,
      onMajor,
    );
    splitLine(
      buckets,
      pointAt(frame, step, -nSteps, i),
      pointAt(frame, step, nSteps, i),
      frame.origin,
      extent,
      onMajor,
    );
  }
  addBuckets(scene, minor, GRID);
  addBuckets(scene, major, GRID_MAJOR);
  const xAxis = new Map<number, number[]>();
  const yAxis = new Map<number, number[]>();
  splitLine(
    xAxis,
    pointAt(frame, step, -nSteps, 0),
    pointAt(frame, step, nSteps, 0),
    frame.origin,
    extent,
    true,
  );
  splitLine(
    yAxis,
    pointAt(frame, step, 0, -nSteps),
    pointAt(frame, step, 0, nSteps),
    frame.origin,
    extent,
    true,
  );
  addBuckets(scene, xAxis, AXIS_X);
  addBuckets(scene, yAxis, AXIS_Y);
}
