import {
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PlaneGeometry,
  ShadowMaterial,
  SRGBColorSpace,
  Uint32BufferAttribute,
  BufferGeometry,
  type Scene,
  type WebGLRenderer,
} from 'three';

/** Matte solid: slight specular, no metal. */
export const SOLID_ROUGHNESS = 0.6;
export const SOLID_METALNESS = 0;
/** Feature edges: faces meeting steeper than this are drawn. */
export const EDGE_THRESHOLD_DEG = 30;
export const EDGE_OPACITY = 0.35;

/**
 * World-fixed key from the upper front-right.
 * Front is −Y (the Front camera sits on −Y), up is +Z, right is +X.
 */
const KEY_DIR = { x: 1, y: -1, z: 1.05 };
/** Softer fill from the lower back-left, still world-fixed. */
const FILL_DIR = { x: -0.85, y: 0.55, z: 0.4 };

type Aabb = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
};

let backgroundTexture: CanvasTexture | null = null;

/** Vertical gradient in the #1b1e21 family (lighter top, darker bottom). */
export function studioBackground(): CanvasTexture {
  if (backgroundTexture) {
    return backgroundTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, '#262b30');
    gradient.addColorStop(0.55, '#1b1e21');
    gradient.addColorStop(1, '#14171a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 4, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  backgroundTexture = texture;
  return texture;
}

/** Antialias is set by the renderer constructor; cap the pixel ratio at 2. */
export function configureWorldRenderer(renderer: WebGLRenderer, pixelRatio: number): void {
  renderer.setPixelRatio(Math.min(pixelRatio, 2));
  renderer.setClearColor(new Color(0x1b1e21), 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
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

function configureKeyShadow(light: DirectionalLight, span: number, dist: number): void {
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.radius = 4;
  light.shadow.bias = -0.0008;
  light.shadow.normalBias = 0.04;
  const cam = light.shadow.camera;
  const half = span * 1.35;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = Math.max(1, dist * 0.15);
  cam.far = dist * 2.6;
  cam.updateProjectionMatrix();
}

function addLights(scene: Scene, bounds: Aabb): void {
  scene.add(new HemisphereLight(0xd7dde3, 0x32383e, 0.7));
  const key = new DirectionalLight(0xfff4ea, 2.6);
  const span = placeKey(key, bounds);
  const dist = key.position.distanceTo(key.target.position);
  configureKeyShadow(key, span, dist);
  scene.add(key.target);
  scene.add(key);
  const fill = new DirectionalLight(0xc5d0dc, 0.9);
  fill.position.set(
    key.target.position.x + FILL_DIR.x * dist,
    key.target.position.y + FILL_DIR.y * dist,
    key.target.position.z + FILL_DIR.z * dist,
  );
  scene.add(fill);
}

/** Soft contact shadow on a catcher just under the part (or on Z = 0). */
function addShadowCatcher(scene: Scene, bounds: Aabb): void {
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 40);
  const mesh = new Mesh(
    new PlaneGeometry(span * 4 + 80, span * 4 + 80),
    new ShadowMaterial({ opacity: 0.58, color: 0x050608 }),
  );
  mesh.position.set(
    (bounds.minX + bounds.maxX) / 2,
    (bounds.minY + bounds.maxY) / 2,
    Math.min(0, bounds.minZ) - 0.2,
  );
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  scene.add(mesh);
}

/** Key, fill, hemisphere, and a soft contact-shadow catcher. No flat ambient. */
export function addStudioRig(scene: Scene, positionSets: readonly Float32Array[]): void {
  const bounds = boundsOf(positionSets);
  if (!bounds) return;
  addLights(scene, bounds);
  addShadowCatcher(scene, bounds);
}

export function createSolidMaterial(preview: boolean): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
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

/** Silhouette / feature edges from the indexed solid. Rebuilt with the mesh. */
export function createFeatureEdges(
  positionsMm: Float32Array,
  indices: Uint32Array,
): LineSegments | null {
  if (indices.length < 3 || positionsMm.length < 9) return null;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positionsMm, 3));
  geom.setIndex(new Uint32BufferAttribute(indices, 1));
  const edges = new EdgesGeometry(geom, EDGE_THRESHOLD_DEG);
  geom.dispose();
  const attr = edges.getAttribute('position');
  if (attr.count < 2) {
    edges.dispose();
    return null;
  }
  const mat = new LineBasicMaterial({
    color: 0x14171a,
    transparent: true,
    opacity: EDGE_OPACITY,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return new LineSegments(edges, mat);
}
