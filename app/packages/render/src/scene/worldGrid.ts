import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  LineSegments,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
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
const AXIS_X = 0xd14a4a;
const AXIS_Y = 0x3cbf6e;
const FADE_TO = 0x1b1e21;

let planeTexture: CanvasTexture | null = null;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 0 at the origin, 1 at the far edge of the grid (axes fade later). */
function fadeAmount(distance: number, extent: number, axis: boolean): number {
  const start = extent * (axis ? 0.62 : 0.3);
  const end = extent * (axis ? 1.15 : 1.02);
  return smoothstep(start, end, distance);
}

function fadedRgb(hex: number, amount: number): [number, number, number] {
  const color = new Color(hex);
  color.lerp(new Color(FADE_TO), amount);
  return [color.r, color.g, color.b];
}

function planeFadeTexture(): CanvasTexture {
  if (planeTexture) return planeTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const mid = size / 2;
    const gradient = ctx.createRadialGradient(mid, mid, size * 0.05, mid, mid, size * 0.5);
    gradient.addColorStop(0, 'rgba(26, 34, 40, 0.5)');
    gradient.addColorStop(0.5, 'rgba(26, 34, 40, 0.18)');
    gradient.addColorStop(1, 'rgba(26, 34, 40, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  planeTexture = texture;
  return texture;
}

function pointAt(frame: GridFrame, step: number, i: number, j: number): Xyz {
  const { origin: o, xAxis: x, yAxis: y } = frame;
  return {
    x: o.x + x.x * i * step + y.x * j * step,
    y: o.y + x.y * i * step + y.y * j * step,
    z: o.z + x.z * i * step + y.z * j * step,
  };
}

function pushSegment(
  positions: number[],
  colors: number[],
  a: Xyz,
  b: Xyz,
  hex: number,
  origin: Xyz,
  extent: number,
  axis: boolean,
): void {
  const da = Math.hypot(a.x - origin.x, a.y - origin.y, a.z - origin.z);
  const db = Math.hypot(b.x - origin.x, b.y - origin.y, b.z - origin.z);
  const ca = fadedRgb(hex, fadeAmount(da, extent, axis));
  const cb = fadedRgb(hex, fadeAmount(db, extent, axis));
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2]);
}

function addColoredLines(
  scene: Scene,
  positions: number[],
  colors: number[],
  segments: boolean,
): void {
  if (positions.length < 6) return;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mat = new LineBasicMaterial({ vertexColors: true });
  scene.add(segments ? new LineSegments(geom, mat) : new Line(geom, mat));
}

function addGroundPlane(scene: Scene, frame: GridFrame, extent: number): void {
  const mesh = new Mesh(
    new PlaneGeometry(extent * 2, extent * 2),
    new MeshBasicMaterial({
      map: planeFadeTexture(),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const mid = new Vector3(frame.origin.x, frame.origin.y, frame.origin.z);
  const normal = new Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
  mesh.position.copy(mid);
  mesh.lookAt(mid.clone().add(normal));
  scene.add(mesh);
}

/** Sketch-plane grid that fades into the background with distance from the origin. */
export function addFadingGrid(scene: Scene, frame: GridFrame, gridSizeMm: number): void {
  const extent = 120;
  const step = gridSizeMm > 0 ? gridSizeMm : 5;
  const nSteps = Math.ceil(extent / step);
  addGroundPlane(scene, frame, extent);
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = -nSteps; i <= nSteps; i += 1) {
    if (i === 0) continue;
    pushSegment(
      positions,
      colors,
      pointAt(frame, step, i, -nSteps),
      pointAt(frame, step, i, nSteps),
      GRID,
      frame.origin,
      extent,
      false,
    );
    pushSegment(
      positions,
      colors,
      pointAt(frame, step, -nSteps, i),
      pointAt(frame, step, nSteps, i),
      GRID,
      frame.origin,
      extent,
      false,
    );
  }
  addColoredLines(scene, positions, colors, true);
  const xPos: number[] = [];
  const xCol: number[] = [];
  const yPos: number[] = [];
  const yCol: number[] = [];
  pushSegment(
    xPos,
    xCol,
    pointAt(frame, step, -nSteps, 0),
    pointAt(frame, step, nSteps, 0),
    AXIS_X,
    frame.origin,
    extent,
    true,
  );
  pushSegment(
    yPos,
    yCol,
    pointAt(frame, step, 0, -nSteps),
    pointAt(frame, step, 0, nSteps),
    AXIS_Y,
    frame.origin,
    extent,
    true,
  );
  addColoredLines(scene, xPos, xCol, false);
  addColoredLines(scene, yPos, yCol, false);
}
