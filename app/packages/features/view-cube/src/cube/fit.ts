import type { CameraState, NodeId, ProjectDocument, Vec3 } from '@3da/core';
import type { LookAtSolid } from './lookAt';
import {
  DEFAULT_PROJECT_PX_PER_MM,
  PERSPECTIVE_VERTICAL_FOV_DEG,
  XY_PLANE_FRAME,
  cameraBasis,
  planeFrameFromNode,
  sketchToWorld,
} from './project';
import { cameraDistance } from './views';

export type WorldBounds3 = {
  readonly min: Vec3;
  readonly max: Vec3;
};

type MutableBounds = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  count: number;
};

const FIT_FILL_FRACTION = 0.72;
const FIT_MIN_SPAN_MM = 20;
const FIT_MIN_ZOOM = 0.1;
const FIT_MAX_ZOOM = 100;

function createBounds(): MutableBounds {
  return {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
    count: 0,
  };
}

function addWorldPoint(b: MutableBounds, x: number, y: number, z: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  b.minX = Math.min(b.minX, x);
  b.minY = Math.min(b.minY, y);
  b.minZ = Math.min(b.minZ, z);
  b.maxX = Math.max(b.maxX, x);
  b.maxY = Math.max(b.maxY, y);
  b.maxZ = Math.max(b.maxZ, z);
  b.count += 1;
}

function isNodeVisible(doc: ProjectDocument, nodeId: NodeId): boolean {
  let current = doc.nodes[nodeId];
  const seen = new Set<NodeId>();
  while (current) {
    if (!current.visible) return false;
    if (current.parentId === null || seen.has(current.id)) return true;
    seen.add(current.id);
    current = doc.nodes[current.parentId];
  }
  return false;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function roundVec(v: Vec3): Vec3 {
  return { x: round4(v.x), y: round4(v.y), z: round4(v.z) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Collects the world-space AABB of all visible solids and visible sketch geometry. */
export function collectVisibleSceneBounds(
  doc: ProjectDocument,
  solids: readonly LookAtSolid[],
): WorldBounds3 | null {
  const bounds = createBounds();
  for (const solid of solids) {
    const pos = solid.mesh.positionsMm;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      addWorldPoint(bounds, pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0);
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch' || !isNodeVisible(doc, node.id)) continue;
    const plane = doc.nodes[node.planeId];
    const frame = plane?.kind === 'plane' ? planeFrameFromNode(plane) : XY_PLANE_FRAME;
    for (const entity of Object.values(node.entities)) {
      if (entity.kind === 'point') {
        const w = sketchToWorld({ x: entity.xMm, y: entity.yMm }, frame);
        addWorldPoint(bounds, w.x, w.y, w.z);
      } else if (entity.kind === 'circle') {
        const center = node.entities[entity.centerPointId];
        if (center?.kind === 'point') {
          const r = entity.diameterMm / 2;
          for (const [dx, dy] of [
            [-r, 0],
            [r, 0],
            [0, -r],
            [0, r],
          ] as const) {
            const w = sketchToWorld({ x: center.xMm + dx, y: center.yMm + dy }, frame);
            addWorldPoint(bounds, w.x, w.y, w.z);
          }
        }
      }
    }
  }
  if (bounds.count === 0) return null;
  return {
    min: { x: bounds.minX, y: bounds.minY, z: bounds.minZ },
    max: { x: bounds.maxX, y: bounds.maxY, z: bounds.maxZ },
  };
}

/** Frames a world-space AABB in Ortho or Persp while preserving look direction and up. */
export function fitCameraToBounds(
  camera: CameraState,
  bounds: WorldBounds3 | null,
  viewport: { readonly width: number; readonly height: number },
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
  emptyFallbackTarget: Vec3 = { x: 0, y: 0, z: 0 },
): CameraState {
  const minVp = Math.max(1, Math.min(viewport.width, viewport.height));
  if (bounds === null) {
    const nextZoom = clamp(
      (minVp * FIT_FILL_FRACTION) / (FIT_MIN_SPAN_MM * basePxPerMm),
      FIT_MIN_ZOOM,
      FIT_MAX_ZOOM,
    );
    const deltaX = emptyFallbackTarget.x - camera.target.x;
    const deltaY = emptyFallbackTarget.y - camera.target.y;
    const deltaZ = emptyFallbackTarget.z - camera.target.z;
    return {
      ...camera,
      zoom: round4(nextZoom),
      target: roundVec(emptyFallbackTarget),
      position: roundVec({
        x: camera.position.x + deltaX,
        y: camera.position.y + deltaY,
        z: camera.position.z + deltaZ,
      }),
    };
  }

  const basis = cameraBasis(camera);
  const center: Vec3 = {
    x: (bounds.min.x + bounds.max.x) / 2,
    y: (bounds.min.y + bounds.max.y) / 2,
    z: (bounds.min.z + bounds.max.z) / 2,
  };
  const hx = Math.max(0, (bounds.max.x - bounds.min.x) / 2);
  const hy = Math.max(0, (bounds.max.y - bounds.min.y) / 2);
  const hz = Math.max(0, (bounds.max.z - bounds.min.z) / 2);

  const spanR =
    2 *
    (Math.abs(basis.right.x) * hx + Math.abs(basis.right.y) * hy + Math.abs(basis.right.z) * hz);
  const spanU =
    2 * (Math.abs(basis.up.x) * hx + Math.abs(basis.up.y) * hy + Math.abs(basis.up.z) * hz);
  const halfD =
    Math.abs(basis.look.x) * hx + Math.abs(basis.look.y) * hy + Math.abs(basis.look.z) * hz;

  const span = Math.max(spanR, spanU, FIT_MIN_SPAN_MM);
  const nextZoom = clamp(
    (minVp * FIT_FILL_FRACTION) / (span * basePxPerMm),
    FIT_MIN_ZOOM,
    FIT_MAX_ZOOM,
  );

  let dist = Math.max(cameraDistance(camera), halfD + Math.max(span, FIT_MIN_SPAN_MM));
  if (camera.projection === 'perspective') {
    const tanHalfV = Math.tan(((PERSPECTIVE_VERTICAL_FOV_DEG / 2) * Math.PI) / 180);
    const aspect = Math.max(viewport.width, 1) / Math.max(viewport.height, 1);
    const reqHalf = Math.max(spanU / 2, spanR / 2 / aspect, FIT_MIN_SPAN_MM / 2);
    dist = Math.max(1, halfD + (reqHalf * nextZoom) / (FIT_FILL_FRACTION * tanHalfV));
  }

  return {
    ...camera,
    zoom: round4(nextZoom),
    target: roundVec(center),
    position: roundVec({
      x: center.x - basis.look.x * dist,
      y: center.y - basis.look.y * dist,
      z: center.z - basis.look.z * dist,
    }),
  };
}

/** Frames all visible solids and visible sketch geometry in the current viewport. */
export function fitCameraToScene(
  camera: CameraState,
  doc: ProjectDocument,
  solids: readonly LookAtSolid[],
  viewport: { readonly width: number; readonly height: number },
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
  emptyFallbackTarget: Vec3 = { x: 0, y: 0, z: 0 },
): CameraState {
  return fitCameraToBounds(
    camera,
    collectVisibleSceneBounds(doc, solids),
    viewport,
    basePxPerMm,
    emptyFallbackTarget,
  );
}
