import { DoubleSide, Raycaster, Vector2, Vector3, type Camera, type Ray } from 'three';
import type { CameraState, Vec3 } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import { recordFallbackBoxPick } from './bvhWorkerClient';
import { faceIdForTriangle, solidPickMetadata, tryGetSolidPickIndex } from './solidPickIndex';
import type { WorldSolidMesh } from './worldSolids';

export type SolidElementKind = 'body' | 'face' | 'edge' | 'vertex';

export type SolidElementFilters = {
  readonly body: boolean;
  readonly face: boolean;
  readonly edge: boolean;
  readonly vertex?: boolean | undefined;
};

/** The element under the pointer: vertex beats edge beats face beats body (when enabled). */
export type SolidElementHit = {
  readonly kind: SolidElementKind;
  readonly handleId: string;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  /** Index into the body's B-rep vertex list (`solidPickIndex(mesh).verticesMm`). */
  readonly vertexId?: number | undefined;
  /** Surface point under the pointer, or the vertex position for a vertex hit (mm). */
  readonly pointMm: Vec3;
  /** Ray distance to the surface hit (mm). */
  readonly distance: number;
  readonly triangleIndex: number;
};

type Viewport = { readonly width: number; readonly height: number };

/** Screen-space pick radius for vertices and edges (desktop guess). */
export const ELEMENT_PICK_TOLERANCE_PX = 6;

function cameraFor(view: CameraState, viewport: Viewport): Camera {
  const camera = createMatchedThreeCamera(view);
  syncThreeCamera(camera, view, viewport);
  camera.updateMatrixWorld(true);
  return camera;
}

type Projector = (x: number, y: number, z: number) => { x: number; y: number; depth: number };

function projector(camera: Camera, viewport: Viewport, raycaster: Raycaster): Projector {
  const v = new Vector3();
  const { origin, direction } = raycaster.ray;
  return (x, y, z) => {
    v.set(x, y, z);
    const depth =
      (x - origin.x) * direction.x + (y - origin.y) * direction.y + (z - origin.z) * direction.z;
    v.project(camera);
    return {
      x: ((v.x + 1) / 2) * viewport.width,
      y: ((-v.y + 1) / 2) * viewport.height,
      depth,
    };
  };
}

/** A point counts as visible when it is not much deeper than the surface under the pointer. */
function visible(depth: number, hitDepth: number): boolean {
  return depth <= hitDepth + Math.max(0.5, hitDepth * 0.01);
}

function nearestVertex(
  verticesMm: Float32Array,
  project: Projector,
  pointer: { x: number; y: number },
  hitDepth: number,
  tolerancePx: number,
): { index: number; point: Vec3 } | null {
  let best: { index: number; point: Vec3; d: number } | null = null;
  for (let i = 0; i + 2 < verticesMm.length; i += 3) {
    const x = verticesMm[i] ?? 0;
    const y = verticesMm[i + 1] ?? 0;
    const z = verticesMm[i + 2] ?? 0;
    const p = project(x, y, z);
    const d = Math.hypot(p.x - pointer.x, p.y - pointer.y);
    if (d > tolerancePx || !visible(p.depth, hitDepth)) continue;
    if (!best || d < best.d) best = { index: i / 3, point: { x, y, z }, d };
  }
  return best ? { index: best.index, point: best.point } : null;
}

/** Pointer distance to a projected segment and the depth at the closest point. */
function segmentDistance(
  a: { x: number; y: number; depth: number },
  b: { x: number; y: number; depth: number },
  pointer: { x: number; y: number },
): { d: number; depth: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 > 0
      ? Math.min(1, Math.max(0, ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / len2))
      : 0;
  const d = Math.hypot(a.x + t * dx - pointer.x, a.y + t * dy - pointer.y);
  return { d, depth: a.depth + t * (b.depth - a.depth) };
}

function nearestEdge(
  solid: WorldSolidMesh,
  project: Projector,
  pointer: { x: number; y: number },
  hitDepth: number,
  tolerancePx: number,
): number | null {
  const pos = solid.mesh.edgePositionsMm;
  const groups = solid.mesh.edgeGroups;
  if (pos === undefined || groups === undefined) return null;
  let best: { edgeId: number; d: number } | null = null;
  for (const group of groups) {
    // Edge polylines are stored as segment pairs (the convention of the kernel edge data).
    for (let i = 0; i + 1 < group.count; i += 2) {
      const i0 = (group.start + i) * 3;
      const a = project(pos[i0] ?? 0, pos[i0 + 1] ?? 0, pos[i0 + 2] ?? 0);
      const b = project(pos[i0 + 3] ?? 0, pos[i0 + 4] ?? 0, pos[i0 + 5] ?? 0);
      const s = segmentDistance(a, b, pointer);
      if (s.d > tolerancePx || !visible(s.depth, hitDepth)) continue;
      if (!best || s.d < best.d) best = { edgeId: group.edgeId, d: s.d };
    }
  }
  return best ? best.edgeId : null;
}

function raycastSolid(
  solid: WorldSolidMesh,
  ray: Ray,
): { readonly point: Vector3; readonly distance: number; readonly tri: number } | null {
  const index = tryGetSolidPickIndex(solid.mesh);
  if (index) {
    const hit = index.bvh.raycastFirst(ray, DoubleSide);
    if (!hit) return null;
    return { point: hit.point, distance: hit.distance, tri: hit.faceIndex ?? 0 };
  }
  const box = solidPickMetadata(solid.mesh).boundingBox;
  if (box.isEmpty()) return null;
  const point = new Vector3();
  if (!ray.intersectBox(box, point)) return null;
  recordFallbackBoxPick();
  return { point, distance: ray.origin.distanceTo(point), tri: -1 };
}

/**
 * Resolves the body, face, edge or vertex under a canvas pointer. The ray hit uses each
 * body's BVH (`three-mesh-bvh`, built once per tessellation or off-thread when `bvhWorker`
 * is active, with bounding-box fallback until ready); vertices and edges of the hit body are
 * then matched in screen space within `tolerancePx`, skipping hidden ones.
 */
export function pickSolidElement(args: {
  readonly camera: CameraState;
  readonly viewport: Viewport;
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly filters: SolidElementFilters;
  readonly tolerancePx?: number | undefined;
  /** X-ray: skip the hidden-behind-the-surface test for vertices and edges. */
  readonly xray?: boolean | undefined;
}): SolidElementHit | null {
  const { filters, viewport, pointerPx } = args;
  if (args.solids.length === 0) return null;
  if (!filters.body && !filters.face && !filters.edge && !filters.vertex) return null;
  const camera = cameraFor(args.camera, viewport);
  const raycaster = new Raycaster();
  const ndc = new Vector2(
    viewport.width > 0 ? (pointerPx.x / viewport.width) * 2 - 1 : 0,
    viewport.height > 0 ? -(pointerPx.y / viewport.height) * 2 + 1 : 0,
  );
  raycaster.setFromCamera(ndc, camera);
  let nearest: { solid: WorldSolidMesh; point: Vector3; distance: number; tri: number } | null =
    null;
  for (const solid of args.solids) {
    const hit = raycastSolid(solid, raycaster.ray);
    if (hit && (!nearest || hit.distance < nearest.distance)) {
      nearest = { solid, point: hit.point, distance: hit.distance, tri: hit.tri };
    }
  }
  if (!nearest) return null;
  const { solid, distance, tri } = nearest;
  const pointMm = { x: nearest.point.x, y: nearest.point.y, z: nearest.point.z };
  const base = { handleId: solid.handleId, distance, triangleIndex: tri, pointMm };
  const tolerance = args.tolerancePx ?? ELEMENT_PICK_TOLERANCE_PX;
  const project = projector(camera, viewport, raycaster);
  const depthLimit = args.xray ? Number.POSITIVE_INFINITY : distance;
  const meta = solidPickMetadata(solid.mesh);
  if (filters.vertex) {
    const v = nearestVertex(meta.verticesMm, project, pointerPx, depthLimit, tolerance);
    if (v) return { ...base, kind: 'vertex', vertexId: v.index, pointMm: v.point };
  }
  if (filters.edge) {
    const edgeId = nearestEdge(solid, project, pointerPx, depthLimit, tolerance);
    if (edgeId !== null) return { ...base, kind: 'edge', edgeId };
  }
  if (filters.face) {
    const faceId = faceIdForTriangle(meta.faceGroups, tri);
    return { ...base, kind: 'face', faceId };
  }
  return filters.body ? { ...base, kind: 'body' } : null;
}

/** Most entries the Select other stack lists for one pointer position. */
export const SELECT_OTHER_MAX_ENTRIES = 12;

function nearestHits(
  solids: readonly WorldSolidMesh[],
  ray: Raycaster['ray'],
): { solid: WorldSolidMesh; distance: number; tri: number; point: Vector3 }[] {
  const out: { solid: WorldSolidMesh; distance: number; tri: number; point: Vector3 }[] = [];
  for (const solid of solids) {
    const hit = raycastSolid(solid, ray);
    if (hit) {
      out.push({ solid, distance: hit.distance, tri: hit.tri, point: hit.point });
    }
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/**
 * Everything a click could pick under the pointer, front to back (the Select other stack):
 * for each body the ray reaches, the vertex or edge within `tolerancePx`, the face, then the
 * body itself; bodies are ordered by hit distance. Hit-tests every body in `solids`, so the
 * caller decides whether ghosts are included.
 */
export function pickSolidStack(args: {
  readonly camera: CameraState;
  readonly viewport: Viewport;
  readonly pointerPx: { readonly x: number; readonly y: number };
  readonly solids: readonly WorldSolidMesh[];
  readonly tolerancePx?: number | undefined;
  readonly xray?: boolean | undefined;
}): SolidElementHit[] {
  const { viewport, pointerPx } = args;
  if (args.solids.length === 0) return [];
  const camera = cameraFor(args.camera, viewport);
  const raycaster = new Raycaster();
  raycaster.setFromCamera(
    new Vector2(
      viewport.width > 0 ? (pointerPx.x / viewport.width) * 2 - 1 : 0,
      viewport.height > 0 ? -(pointerPx.y / viewport.height) * 2 + 1 : 0,
    ),
    camera,
  );
  const project = projector(camera, viewport, raycaster);
  const tolerance = args.tolerancePx ?? ELEMENT_PICK_TOLERANCE_PX;
  const out: SolidElementHit[] = [];
  for (const { solid, distance, tri, point } of nearestHits(args.solids, raycaster.ray)) {
    const pointMm = { x: point.x, y: point.y, z: point.z };
    const base = { handleId: solid.handleId, distance, triangleIndex: tri, pointMm };
    const depthLimit = args.xray ? Number.POSITIVE_INFINITY : distance;
    const meta = solidPickMetadata(solid.mesh);
    const vertex = nearestVertex(meta.verticesMm, project, pointerPx, depthLimit, tolerance);
    if (vertex) {
      out.push({ ...base, kind: 'vertex', vertexId: vertex.index, pointMm: vertex.point });
    }
    const edgeId = nearestEdge(solid, project, pointerPx, depthLimit, tolerance);
    if (edgeId !== null) out.push({ ...base, kind: 'edge', edgeId });
    out.push({
      ...base,
      kind: 'face',
      faceId: faceIdForTriangle(meta.faceGroups, tri),
    });
    out.push({ ...base, kind: 'body' });
  }
  return out.slice(0, SELECT_OTHER_MAX_ENTRIES);
}
