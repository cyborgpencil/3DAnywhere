import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Vec3, WorldSolidMeshData } from '@3da/core';
import { disposeObject } from './disposeObject';

/** Independent ortho view of one blueprint box (see `DocumentBlueprintView`). */
export type BlueprintDrawingView = {
  /** Vector from the model centre toward the viewer (need not be unit length). */
  readonly dir: Vec3;
  /** Up hint of the view (need not be unit length or perpendicular). */
  readonly up: Vec3;
  /** Zoom multiplier on the auto-fitted model (1 = model fills the box). */
  readonly zoom: number;
};

export type BlueprintBounds = {
  readonly center: Vec3;
  readonly radius: number;
};

export type BlueprintFit = {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
  readonly halfWidth: number;
  readonly halfHeight: number;
  readonly far: number;
};

/** Edge crease angle that draws a line (matches the main viewport feature edges). */
const BLUEPRINT_EDGE_THRESHOLD_DEG = 30;
/** Past this many triangles the crease scan is skipped and kernel edges (if any) are used only. */
const MAX_BLUEPRINT_EDGE_TRIANGLES = 400_000;
/** Silhouette outline thickness in pixels (inverted-hull). */
const SILHOUETTE_PX = 1.5;
const FIT_MARGIN = 1.12;
const MAX_ZOOM = 64;
const MIN_ZOOM = 0.05;

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-9) return fallback;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** Bounding sphere (centre and radius, mm) of all given positions arrays. */
export function computeBlueprintBounds(positions: readonly Float32Array[]): BlueprintBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const arr of positions) {
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const x = arr[i] ?? 0;
      const y = arr[i + 1] ?? 0;
      const z = arr[i + 2] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
  const radius = Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2, 1e-3);
  return { center, radius };
}

/** Fits an ortho camera to a bounding sphere for one box view and the box aspect ratio. */
export function computeBlueprintFit(
  bounds: BlueprintBounds,
  view: BlueprintDrawingView,
  aspect: number,
): BlueprintFit {
  const dir = normalize(view.dir, { x: 0.577, y: -0.577, z: 0.577 });
  let up = normalize(view.up, { x: 0, y: 0, z: 1 });
  // A view looking straight along the up hint needs another reference up.
  if (Math.abs(up.x * dir.x + up.y * dir.y + up.z * dir.z) > 0.9995) {
    up = Math.abs(dir.z) > 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  }
  const right = normalize(cross(up, dir), { x: 1, y: 0, z: 0 });
  const trueUp = normalize(cross(dir, right), up);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(view.zoom) ? view.zoom : 1));
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const half = (bounds.radius * FIT_MARGIN) / zoom;
  const halfHeight = safeAspect >= 1 ? half : half / safeAspect;
  const halfWidth = safeAspect >= 1 ? half * safeAspect : half;
  const distance = bounds.radius * 4;
  return {
    position: {
      x: bounds.center.x + dir.x * distance,
      y: bounds.center.y + dir.y * distance,
      z: bounds.center.z + dir.z * distance,
    },
    target: bounds.center,
    up: trueUp,
    halfWidth,
    halfHeight,
    far: distance + bounds.radius * 4,
  };
}

type SolidBuild = {
  readonly fill: BufferGeometry;
  readonly hull: BufferGeometry;
  readonly edges: BufferGeometry | null;
};

/** Small LRU so re-orbiting never rebuilds geometry, while rebuilt meshes free their GPU buffers. */
const MAX_CACHED_SOLIDS = 12;
const buildCache = new Map<WorldSolidMeshData, SolidBuild>();

function evictOldSolids(): void {
  while (buildCache.size > MAX_CACHED_SOLIDS) {
    const oldest = buildCache.keys().next();
    if (oldest.done) return;
    const built = buildCache.get(oldest.value);
    built?.fill.dispose();
    built?.hull.dispose();
    built?.edges?.dispose();
    buildCache.delete(oldest.value);
  }
}

function hasUsableNormals(normals: Float32Array, positions: Float32Array): boolean {
  if (normals.length !== positions.length) return false;
  const limit = Math.min(normals.length, 60);
  for (let i = 0; i < limit; i += 1) if ((normals[i] ?? 0) !== 0) return true;
  return false;
}

function buildSolid(mesh: WorldSolidMeshData): SolidBuild {
  const cached = buildCache.get(mesh);
  if (cached) {
    buildCache.delete(mesh);
    buildCache.set(mesh, cached);
    return cached;
  }
  const positions = mesh.positionsMm;
  const fill = new BufferGeometry();
  fill.setAttribute('position', new BufferAttribute(positions, 3));
  fill.setIndex(new BufferAttribute(mesh.indices, 1));
  const hull = new BufferGeometry();
  hull.setAttribute('position', new BufferAttribute(positions, 3));
  hull.setIndex(new BufferAttribute(mesh.indices, 1));
  if (hasUsableNormals(mesh.normals, positions)) {
    hull.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  } else {
    hull.computeVertexNormals();
  }
  let edges: BufferGeometry | null = null;
  if (mesh.edgePositionsMm !== undefined && mesh.edgePositionsMm.length >= 6) {
    edges = new BufferGeometry();
    edges.setAttribute('position', new BufferAttribute(mesh.edgePositionsMm, 3));
  } else if (mesh.indices.length >= 3 && mesh.indices.length / 3 <= MAX_BLUEPRINT_EDGE_TRIANGLES) {
    edges = new EdgesGeometry(fill, BLUEPRINT_EDGE_THRESHOLD_DEG);
    if (edges.getAttribute('position').count < 2) {
      edges.dispose();
      edges = null;
    }
  }
  const built = { fill, hull, edges };
  buildCache.set(mesh, built);
  evictOldSolids();
  return built;
}

const SILHOUETTE_VERTEX = `
uniform float uThickness;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 n = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
  float len = length(n);
  if (len > 1e-4) p.xy += (n / len) * uThickness * p.w;
  gl_Position = p;
}`;
const SILHOUETTE_FRAGMENT = `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`;

export type BlueprintLineDrawingInput = {
  readonly meshes: readonly WorldSolidMeshData[];
  readonly view: BlueprintDrawingView;
  readonly widthPx: number;
  readonly heightPx: number;
};

type Shared = {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly fillMaterial: MeshBasicMaterial;
  readonly lineMaterial: LineBasicMaterial;
  readonly hullMaterial: ShaderMaterial;
};

let shared: Shared | null = null;

function ensureShared(): Shared | null {
  if (shared) return shared;
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setClearColor(new Color(0xffffff), 1);
    shared = {
      renderer,
      scene: new Scene(),
      camera: new OrthographicCamera(-1, 1, 1, -1, 0.01, 1000),
      fillMaterial: new MeshBasicMaterial({
        color: 0xffffff,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      lineMaterial: new LineBasicMaterial({ color: 0x000000 }),
      hullMaterial: new ShaderMaterial({
        vertexShader: SILHOUETTE_VERTEX,
        fragmentShader: SILHOUETTE_FRAGMENT,
        side: BackSide,
        uniforms: { uThickness: { value: 0.01 } },
      }),
    };
    return shared;
  } catch {
    return null;
  }
}

/**
 * Draws a crisp black-on-white technical line drawing (feature edges plus silhouette outline over a
 * white hidden-surface fill) of `meshes` into `target`, using one shared offscreen WebGL renderer.
 * Returns `false` when WebGL is unavailable or there is nothing to draw (the caller paints white).
 */
export function drawBlueprintLineDrawing(
  target: HTMLCanvasElement,
  input: BlueprintLineDrawingInput,
): boolean {
  const ctx = target.getContext('2d');
  const gl = ensureShared();
  const width = Math.max(1, Math.floor(input.widthPx));
  const height = Math.max(1, Math.floor(input.heightPx));
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  if (!ctx) return false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  if (!gl || input.meshes.length === 0) return false;
  const bounds = computeBlueprintBounds(input.meshes.map((m) => m.positionsMm));
  if (!bounds) return false;

  const group: Mesh[] = [];
  const lines: LineSegments[] = [];
  for (const mesh of input.meshes) {
    const built = buildSolid(mesh);
    const fillMesh = new Mesh(built.fill, gl.fillMaterial);
    const hullMesh = new Mesh(built.hull, gl.hullMaterial);
    gl.scene.add(fillMesh, hullMesh);
    group.push(fillMesh, hullMesh);
    if (built.edges) {
      const seg = new LineSegments(built.edges, gl.lineMaterial);
      gl.scene.add(seg);
      lines.push(seg);
    }
  }

  const fit = computeBlueprintFit(bounds, input.view, width / height);
  const cam = gl.camera;
  cam.left = -fit.halfWidth;
  cam.right = fit.halfWidth;
  cam.top = fit.halfHeight;
  cam.bottom = -fit.halfHeight;
  cam.near = 0.01;
  cam.far = fit.far;
  cam.up.set(fit.up.x, fit.up.y, fit.up.z);
  cam.position.set(fit.position.x, fit.position.y, fit.position.z);
  cam.lookAt(new Vector3(fit.target.x, fit.target.y, fit.target.z));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  // 1 px in NDC is 2 / height; the hull offsets in clip space.
  gl.hullMaterial.uniforms.uThickness = { value: (SILHOUETTE_PX * 2) / height };

  gl.renderer.setPixelRatio(1);
  gl.renderer.setSize(width, height, false);
  gl.renderer.render(gl.scene, cam);
  ctx.drawImage(gl.renderer.domElement, 0, 0, width, height);

  for (const obj of [...group, ...lines]) gl.scene.remove(obj);
  return true;
}

/** Releases the shared renderer, materials and cached geometry (call when the sheet unmounts for good). */
export function disposeBlueprintLineDrawing(): void {
  if (!shared) return;
  disposeObject(shared.scene);
  for (const built of buildCache.values()) {
    built.fill.dispose();
    built.hull.dispose();
    built.edges?.dispose();
  }
  buildCache.clear();
  shared.fillMaterial.dispose();
  shared.lineMaterial.dispose();
  shared.hullMaterial.dispose();
  shared.renderer.dispose();
  shared = null;
}
