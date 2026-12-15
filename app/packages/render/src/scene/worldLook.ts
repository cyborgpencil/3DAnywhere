import { isFeatureEnabled, type BodyStyle } from '@3da/core';
import {
  BufferAttribute,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  BufferGeometry,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';

/** Matte solid: slight specular, no metal. */
export const SOLID_ROUGHNESS = 0.6;
export const SOLID_METALNESS = 0;
/** Feature edges: faces meeting steeper than this are drawn. */
export const EDGE_THRESHOLD_DEG = 30;
/**
 * Maximum triangle count for computing `EdgesGeometry` on the main thread when a mesh has no
 * worker-supplied `edgePositionsMm`. B-rep solids and Mesh-mode bodies carry `edgePositionsMm`;
 * large edge-less imports above this limit skip CPU `EdgesGeometry` to protect the 16.7 ms frame budget.
 */
export const MAX_MAIN_THREAD_EDGES_TRIANGLES = 8_000;
/** Matches the desktop viewport mockup stroke (`#22272b` at 75%). */
export const EDGE_OPACITY = 0.75;

/**
 * World-fixed key from the upper front-right, mostly overhead.
 * Front is −Y, up is +Z, right is +X. Direction matches the desktop viewport mockup.
 */
const KEY_DIR = { x: 0.249, y: -0.449, z: 0.858 };
/** Softer fill from the upper front-left, still world-fixed. */
const FILL_DIR = { x: -0.881, y: -0.411, z: 0.235 };

type Aabb = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
};

let backgroundTexture: CanvasTexture | null = null;

/**
 * Radial graphite gradient from the desktop viewport mockup.
 * Drawn in a square so stretching it to the viewport makes the ellipse.
 * The bright region is the upper part of the view, around 38% from the top.
 */
export function studioBackground(): CanvasTexture {
  if (backgroundTexture) {
    return backgroundTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 44, 6, 64, 44, 76);
    gradient.addColorStop(0, '#2a3036');
    gradient.addColorStop(0.55, '#1f2327');
    gradient.addColorStop(1, '#17191c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  backgroundTexture = texture;
  return texture;
}

/** Maximum resting device pixel ratio for crispness without 4K fill-rate overload. */
export const MAX_WORLD_PIXEL_RATIO = 2;
/** Target pixel ratio while orbiting, dragging, or pulsing zoom under `adaptiveDpr`. */
export const INTERACTIVE_WORLD_PIXEL_RATIO = 1.25;

/** Resolves the target WebGL pixel ratio from `devicePixelRatio`, interaction, and quality cap. */
export function resolveWorldPixelRatio(
  devicePixelRatio: number,
  interactive: boolean,
  maxPixelRatio = MAX_WORLD_PIXEL_RATIO,
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const resting = Math.min(safeDpr, maxPixelRatio);
  return interactive ? Math.min(resting, INTERACTIVE_WORLD_PIXEL_RATIO) : resting;
}

/** Antialias is set by the renderer constructor; cap the pixel ratio by quality profile. */
export function configureWorldRenderer(
  renderer: WebGLRenderer,
  pixelRatio: number,
  maxPixelRatio = MAX_WORLD_PIXEL_RATIO,
): void {
  renderer.setPixelRatio(resolveWorldPixelRatio(pixelRatio, false, maxPixelRatio));
  renderer.setClearColor(new Color(0x17191c), 1);
}

function boundsOf(positionSets: readonly Float32Array[]): Aabb | null {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let count = 0;
  for (const positions of positionSets) {
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i] ?? 0;
      const y = positions[i + 1] ?? 0;
      const z = positions[i + 2] ?? 0;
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
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function placeKey(light: DirectionalLight, bounds: Aabb): number {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const span = Math.max(
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ - bounds.minZ,
    30,
  );
  const dist = Math.max(span * 2.4, 80);
  light.position.set(cx + KEY_DIR.x * dist, cy + KEY_DIR.y * dist, cz + KEY_DIR.z * dist);
  light.target.position.set(cx, cy, cz);
  return span;
}

function addLights(scene: Object3D, bounds: Aabb): void {
  scene.add(new HemisphereLight(0xd7dde3, 0x2a3036, 1.05));
  const key = new DirectionalLight(0xfff4ea, 2.05);
  placeKey(key, bounds);
  const dist = key.position.distanceTo(key.target.position);
  scene.add(key.target);
  scene.add(key);
  const fill = new DirectionalLight(0xc5d0dc, 0.8);
  fill.position.set(
    key.target.position.x + FILL_DIR.x * dist,
    key.target.position.y + FILL_DIR.y * dist,
    key.target.position.z + FILL_DIR.z * dist,
  );
  scene.add(fill);
}

let contactTexture: CanvasTexture | null = null;

function contactBlobTexture(): CanvasTexture {
  if (contactTexture) return contactTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    gradient.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  contactTexture = texture;
  return texture;
}

/** Soft footprint under the part, nudged away from the key (toward −X, +Y). */
function addContactBlob(scene: Object3D, bounds: Aabb): void {
  const width = Math.max(bounds.maxX - bounds.minX, 8);
  const depth = Math.max(bounds.maxY - bounds.minY, 8);
  const mesh = new Mesh(
    new PlaneGeometry(width * 1.45, depth * 1.45),
    new MeshBasicMaterial({
      map: contactBlobTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.position.set(
    (bounds.minX + bounds.maxX) / 2 - width * 0.08,
    (bounds.minY + bounds.maxY) / 2 + depth * 0.12,
    Math.min(0, bounds.minZ) + 0.05,
  );
  mesh.renderOrder = 1;
  scene.add(mesh);
}

/** Marks cached procedural textures dirty so a restored or recreated WebGL context re-uploads them. */
export function refreshWorldLookTextures(): void {
  if (backgroundTexture) backgroundTexture.needsUpdate = true;
  if (contactTexture) contactTexture.needsUpdate = true;
}

/** Key, fill, hemisphere, and a soft contact-shadow catcher. No flat ambient. */
export function addStudioRig(scene: Object3D, positionSets: readonly Float32Array[]): void {
  const bounds = boundsOf(positionSets);
  if (!bounds) return;
  addLights(scene, bounds);
  addContactBlob(scene, bounds);
}

/**
 * Lights only (no contact blob) for scenes with no body, so shapes that are not bodies (the CAM
 * machine) are not drawn black: a standard material with no light renders black.
 */
export function addNominalRig(scene: Object3D): void {
  addLights(scene, { minX: -160, minY: -110, minZ: 0, maxX: 160, maxY: 110, maxZ: 120 });
}

export function createSolidMaterial(preview: boolean, vertexColors = false): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors,
    color: 0xffffff,
    roughness: SOLID_ROUGHNESS,
    metalness: SOLID_METALNESS,
    side: DoubleSide,
    transparent: preview,
    opacity: preview ? 0.72 : 1,
    depthWrite: !preview,
    fog: false,
  });
}

/** Updates a solid MeshStandardMaterial roughness and capped metalness in place (`spb2-14`). */
export function applySolidMaterialStyle(mat: Material, style: BodyStyle | undefined): void {
  if (!(mat instanceof MeshStandardMaterial)) return;
  mat.roughness = style ? style.roughness : SOLID_ROUGHNESS;
  mat.metalness = style ? Math.min(style.metalness * 0.45, 0.45) : SOLID_METALNESS;
}

/** Opacity of an other-mode body the user turned back on (about 30%, design/mode-transitions). */
export const GHOST_SOLID_OPACITY = 0.3;
const GHOST_EDGE_COLOR = 0xb9c1c8;
const GHOST_EDGE_OPACITY = 0.6;

/** Unshaded, see-through body for a ghost: no lighting, no depth write. */
export function createGhostSolidMaterial(vertexColors = false): MeshBasicMaterial {
  return new MeshBasicMaterial({
    vertexColors,
    color: 0xffffff,
    side: DoubleSide,
    transparent: true,
    opacity: GHOST_SOLID_OPACITY,
    depthWrite: false,
    fog: false,
  });
}

function edgeLineMaterial(ghost: boolean): LineBasicMaterial {
  return new LineBasicMaterial({
    color: ghost ? GHOST_EDGE_COLOR : 0x22272b,
    transparent: true,
    opacity: ghost ? GHOST_EDGE_OPACITY : EDGE_OPACITY,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/**
 * Silhouette / feature edges for a solid. When the kernel supplies `edgePositionsMm` (and
 * `retainedIndexedRenderer` is enabled), renders those edges directly without running
 * Three's CPU `EdgesGeometry` pass on every triangle.
 */
export function createFeatureEdges(
  positionsMm: Float32Array,
  indices: Uint32Array,
  ghost = false,
  edgePositionsMm?: Float32Array,
): LineSegments | null {
  if (edgePositionsMm !== undefined && isFeatureEnabled('retainedIndexedRenderer')) {
    if (edgePositionsMm.length < 6) return null;
    const edgeGeom = new BufferGeometry();
    edgeGeom.setAttribute('position', new BufferAttribute(edgePositionsMm, 3));
    return new LineSegments(edgeGeom, edgeLineMaterial(ghost));
  }
  if (indices.length < 3 || positionsMm.length < 9) return null;
  if (Math.floor(indices.length / 3) > MAX_MAIN_THREAD_EDGES_TRIANGLES) return null;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(positionsMm, 3));
  geom.setIndex(new BufferAttribute(indices, 1));
  const edges = new EdgesGeometry(geom, EDGE_THRESHOLD_DEG);
  geom.dispose();
  const attr = edges.getAttribute('position');
  if (attr.count < 2) {
    edges.dispose();
    return null;
  }
  return new LineSegments(edges, edgeLineMaterial(ghost));
}
