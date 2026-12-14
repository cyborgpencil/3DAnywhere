import {
  is3DSketch,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import { XY_PLANE_FRAME, planeFrameFromNode, sketchToWorld, type PlaneFrame } from './project';
import { cameraDistance, cameraFromDirection } from './views';

export type LookAtMeshData = {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?:
    | readonly { readonly start: number; readonly count: number; readonly faceId: number }[]
    | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?:
    | readonly { readonly start: number; readonly count: number; readonly edgeId: number }[]
    | undefined;
};

export type LookAtSolid = {
  readonly handleId: string;
  readonly featureId: string | null;
  readonly bodyId?: string | undefined;
  readonly mesh: LookAtMeshData;
};

export type LookAtSelectionRef = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex' | 'sketch';
  readonly handleId: string;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  readonly vertexId?: number | undefined;
  readonly sketchId?: NodeId | undefined;
  readonly pointMm?: Vec3 | undefined;
};

export type LookAtTarget =
  | { readonly kind: 'face'; readonly center: Vec3; readonly normal: Vec3; readonly label: string }
  | { readonly kind: 'point'; readonly center: Vec3; readonly label: string };

export type ResolveLookAtInput = {
  readonly doc: ProjectDocument;
  readonly solids: readonly LookAtSolid[];
  readonly selectedSolids: readonly LookAtSelectionRef[];
  readonly selectedPointId: NodeId | null;
  readonly outlinerSelectedNodeId: NodeId | null;
  readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
};

type Bounds3 = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  count: number;
};

function createBounds(): Bounds3 {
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

function addPoint(b: Bounds3, x: number, y: number, z: number): void {
  b.minX = Math.min(b.minX, x);
  b.minY = Math.min(b.minY, y);
  b.minZ = Math.min(b.minZ, z);
  b.maxX = Math.max(b.maxX, x);
  b.maxY = Math.max(b.maxY, y);
  b.maxZ = Math.max(b.maxZ, z);
  b.count += 1;
}

function boundsCenter(b: Bounds3): Vec3 | null {
  if (b.count === 0) return null;
  return {
    x: (b.minX + b.maxX) / 2,
    y: (b.minY + b.maxY) / 2,
    z: (b.minZ + b.maxZ) / 2,
  };
}

function roundVec(v: Vec3): Vec3 {
  return {
    x: Math.round(v.x * 10_000) / 10_000,
    y: Math.round(v.y * 10_000) / 10_000,
    z: Math.round(v.z * 10_000) / 10_000,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Shifts camera target to `target` while keeping view direction, distance, up, projection, and zoom. */
export function lookAtPoint(camera: CameraState, target: Vec3): CameraState {
  const offset = {
    x: camera.position.x - camera.target.x,
    y: camera.position.y - camera.target.y,
    z: camera.position.z - camera.target.z,
  };
  return {
    ...camera,
    target: roundVec(target),
    position: roundVec({
      x: target.x + offset.x,
      y: target.y + offset.y,
      z: target.z + offset.z,
    }),
  };
}

/** Aims camera along `normal` at `center`, preserving distance, projection, and zoom. */
export function lookAtFace(camera: CameraState, center: Vec3, normal: Vec3): CameraState {
  if (Math.hypot(normal.x, normal.y, normal.z) < 1e-6) {
    return lookAtPoint(camera, center);
  }
  return cameraFromDirection(
    normal,
    center,
    cameraDistance(camera),
    camera.projection,
    camera.zoom,
  );
}

/** Applies a resolved LookAtTarget to `camera`. */
export function lookAtTarget(camera: CameraState, target: LookAtTarget): CameraState {
  if (target.kind === 'face') {
    return lookAtFace(camera, target.center, target.normal);
  }
  return lookAtPoint(camera, target.center);
}

function faceGroupTriangleRange(
  mesh: LookAtMeshData,
  group: { readonly start: number; readonly count: number },
): { readonly triStart: number; readonly triCount: number } {
  const totalTris = Math.floor(mesh.indices.length / 3);
  const groups = mesh.faceGroups ?? [];
  const maxEnd = groups.reduce((acc, item) => Math.max(acc, item.start + item.count), 0);
  if (maxEnd > totalTris) {
    return { triStart: Math.floor(group.start / 3), triCount: Math.floor(group.count / 3) };
  }
  return { triStart: group.start, triCount: group.count };
}

function addTriangleBoundsAndNormal(
  mesh: LookAtMeshData,
  triStart: number,
  triCount: number,
  bounds: Bounds3,
): { nSumX: number; nSumY: number; nSumZ: number; crossX: number; crossY: number; crossZ: number } {
  const { positionsMm, normals, indices } = mesh;
  let nSumX = 0;
  let nSumY = 0;
  let nSumZ = 0;
  let crossX = 0;
  let crossY = 0;
  let crossZ = 0;
  const maxTri = Math.min(Math.floor(indices.length / 3), triStart + triCount);
  for (let t = Math.max(0, triStart); t < maxTri; t += 1) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    if (ia === undefined || ib === undefined || ic === undefined) continue;
    const ax = positionsMm[ia * 3] ?? 0;
    const ay = positionsMm[ia * 3 + 1] ?? 0;
    const az = positionsMm[ia * 3 + 2] ?? 0;
    const bx = positionsMm[ib * 3] ?? 0;
    const by = positionsMm[ib * 3 + 1] ?? 0;
    const bz = positionsMm[ib * 3 + 2] ?? 0;
    const cx = positionsMm[ic * 3] ?? 0;
    const cy = positionsMm[ic * 3 + 1] ?? 0;
    const cz = positionsMm[ic * 3 + 2] ?? 0;
    addPoint(bounds, ax, ay, az);
    addPoint(bounds, bx, by, bz);
    addPoint(bounds, cx, cy, cz);
    nSumX += (normals[ia * 3] ?? 0) + (normals[ib * 3] ?? 0) + (normals[ic * 3] ?? 0);
    nSumY += (normals[ia * 3 + 1] ?? 0) + (normals[ib * 3 + 1] ?? 0) + (normals[ic * 3 + 1] ?? 0);
    nSumZ += (normals[ia * 3 + 2] ?? 0) + (normals[ib * 3 + 2] ?? 0) + (normals[ic * 3 + 2] ?? 0);
    crossX += (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    crossY += (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    crossZ += (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }
  return { nSumX, nSumY, nSumZ, crossX, crossY, crossZ };
}

function addFaceRefToBounds(
  solid: LookAtSolid,
  faceId: number | undefined,
  bounds: Bounds3,
): Vec3 | null {
  const group =
    faceId !== undefined ? solid.mesh.faceGroups?.find((g) => g.faceId === faceId) : undefined;
  if (!group) return null;
  const { triStart, triCount } = faceGroupTriangleRange(solid.mesh, group);
  const sums = addTriangleBoundsAndNormal(solid.mesh, triStart, triCount, bounds);
  if (Math.hypot(sums.nSumX, sums.nSumY, sums.nSumZ) >= 1e-6) {
    return normalize({ x: sums.nSumX, y: sums.nSumY, z: sums.nSumZ });
  }
  if (Math.hypot(sums.crossX, sums.crossY, sums.crossZ) >= 1e-6) {
    return normalize({ x: sums.crossX, y: sums.crossY, z: sums.crossZ });
  }
  return null;
}

function addEdgeRefToBounds(
  solid: LookAtSolid,
  edgeId: number | undefined,
  bounds: Bounds3,
): boolean {
  const pos = solid.mesh.edgePositionsMm;
  const group =
    edgeId !== undefined ? solid.mesh.edgeGroups?.find((g) => g.edgeId === edgeId) : undefined;
  if (!pos || !group) return false;
  for (let i = 0; i < group.count; i += 1) {
    const idx = (group.start + i) * 3;
    if (idx + 2 >= pos.length) break;
    addPoint(bounds, pos[idx] ?? 0, pos[idx + 1] ?? 0, pos[idx + 2] ?? 0);
  }
  return bounds.count > 0;
}

function addPositionsToBounds(positionsMm: Float32Array, bounds: Bounds3): void {
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    addPoint(bounds, positionsMm[i] ?? 0, positionsMm[i + 1] ?? 0, positionsMm[i + 2] ?? 0);
  }
}

function averageCenters(centers: readonly Vec3[]): Vec3 | null {
  if (centers.length === 0) return null;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const c of centers) {
    sx += c.x;
    sy += c.y;
    sz += c.z;
  }
  const n = centers.length;
  return roundVec({ x: sx / n, y: sy / n, z: sz / n });
}

function solidBoundsCenter(solid: LookAtSolid): Vec3 | null {
  const bounds = createBounds();
  addPositionsToBounds(solid.mesh.positionsMm, bounds);
  return boundsCenter(bounds);
}

function bodyNameForSolid(doc: ProjectDocument, solid: LookAtSolid): string {
  const node = Object.values(doc.nodes).find(
    (n) =>
      n.kind === 'body' &&
      (n.id === solid.bodyId ||
        (solid.featureId !== null && n.sourceFeatureId === solid.featureId) ||
        n.id === solid.handleId ||
        `mesh:${n.id}` === solid.handleId ||
        `import:${n.id}` === solid.handleId),
  );
  return node?.name ?? 'Body';
}

function resolveSingleModelRef(
  doc: ProjectDocument,
  solids: readonly LookAtSolid[],
  ref: LookAtSelectionRef,
): LookAtTarget | null {
  const solid = solids.find((s) => s.handleId === ref.handleId);
  if (!solid) return null;
  const bounds = createBounds();
  if (ref.kind === 'vertex' && ref.pointMm) {
    const label = ref.vertexId !== undefined ? `Vertex ${String(ref.vertexId + 1)}` : 'Vertex';
    return { kind: 'point', center: roundVec(ref.pointMm), label };
  }
  if (ref.kind === 'face') {
    const normal = addFaceRefToBounds(solid, ref.faceId, bounds);
    const center = boundsCenter(bounds);
    const label = ref.faceId !== undefined ? `Face ${String(ref.faceId + 1)}` : 'Face';
    if (center && normal) return { kind: 'face', center, normal, label };
    if (center) return { kind: 'point', center, label };
  }
  if (ref.kind === 'edge' && addEdgeRefToBounds(solid, ref.edgeId, bounds)) {
    const center = boundsCenter(bounds);
    const label = ref.edgeId !== undefined ? `Edge ${String(ref.edgeId + 1)}` : 'Edge';
    if (center) return { kind: 'point', center, label };
  }
  const center = solidBoundsCenter(solid);
  if (!center) return null;
  return { kind: 'point', center: roundVec(center), label: bodyNameForSolid(doc, solid) };
}

function resolveMultiModelRefs(
  solids: readonly LookAtSolid[],
  refs: readonly LookAtSelectionRef[],
): LookAtTarget | null {
  const centers: Vec3[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const key = `${ref.kind}:${ref.handleId}:${String(ref.faceId ?? '')}:${String(ref.edgeId ?? '')}:${String(ref.vertexId ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const solid = solids.find((s) => s.handleId === ref.handleId);
    if (!solid) continue;
    if (ref.kind === 'vertex' && ref.pointMm) {
      centers.push(ref.pointMm);
      continue;
    }
    const bounds = createBounds();
    if (ref.kind === 'face') {
      addFaceRefToBounds(solid, ref.faceId, bounds);
      const fc = boundsCenter(bounds);
      if (fc) {
        centers.push(fc);
        continue;
      }
    } else if (ref.kind === 'edge' && addEdgeRefToBounds(solid, ref.edgeId, bounds)) {
      const ec = boundsCenter(bounds);
      if (ec) {
        centers.push(ec);
        continue;
      }
    }
    const bc = solidBoundsCenter(solid);
    if (bc) centers.push(bc);
  }
  const center = averageCenters(centers);
  return center ? { kind: 'point', center, label: 'selection' } : null;
}

function sketchPlaneFrame(doc: ProjectDocument, planeId: NodeId): PlaneFrame {
  const plane = doc.nodes[planeId];
  return plane?.kind === 'plane' ? planeFrameFromNode(plane) : XY_PLANE_FRAME;
}

function resolveOutlinerNodeTarget(
  doc: ProjectDocument,
  solids: readonly LookAtSolid[],
  nodeId: NodeId,
): LookAtTarget | null {
  const node = doc.nodes[nodeId];
  if (!node) return null;
  if (node.kind === 'sketch') {
    const sketch3d = is3DSketch(node);
    const frame = sketchPlaneFrame(doc, node.planeId);
    const bounds = createBounds();
    for (const entity of Object.values(node.entities)) {
      if (entity.kind === 'point') {
        const w = sketch3d
          ? { x: entity.xMm, y: entity.yMm, z: (entity as { readonly zMm?: number }).zMm ?? 0 }
          : sketchToWorld({ x: entity.xMm, y: entity.yMm }, frame);
        addPoint(bounds, w.x, w.y, w.z);
      } else if (entity.kind === 'circle' && !sketch3d) {
        const c = node.entities[entity.centerPointId];
        if (c?.kind === 'point') {
          const r = entity.diameterMm / 2;
          for (const [dx, dy] of [
            [-r, 0],
            [r, 0],
            [0, -r],
            [0, r],
          ] as const) {
            const w = sketchToWorld({ x: c.xMm + dx, y: c.yMm + dy }, frame);
            addPoint(bounds, w.x, w.y, w.z);
          }
        }
      }
    }
    return {
      kind: 'point',
      center: roundVec(boundsCenter(bounds) ?? frame.origin),
      label: node.name,
    };
  }
  if (node.kind === 'body') {
    const solid = solids.find(
      (s) =>
        s.bodyId === node.id ||
        (node.sourceFeatureId !== null && s.featureId === node.sourceFeatureId) ||
        s.handleId === node.id ||
        s.handleId === `mesh:${node.id}` ||
        s.handleId === `import:${node.id}`,
    );
    if (!solid) return null;
    const center = solidBoundsCenter(solid);
    return center ? { kind: 'point', center: roundVec(center), label: node.name } : null;
  }
  if (node.kind === 'plane') {
    return { kind: 'point', center: roundVec(node.originMm), label: node.name };
  }
  if (node.kind === 'axis') {
    return { kind: 'point', center: roundVec(node.originMm), label: node.name };
  }
  if (node.kind === 'point') {
    return { kind: 'point', center: roundVec(node.positionMm), label: node.name };
  }
  if (node.kind === 'image') {
    return { kind: 'point', center: roundVec(node.placement.originMm), label: node.name };
  }
  return null;
}

/**
 * Resolves a LookAt target for one or more Outliner objects/groups:
 * - Single object: aims directly at that object's bounding-box center.
 * - Multiple objects: aims at the average of the individual bounding-box centers.
 */
export function resolveMultiOutlinerLookAtTarget(input: {
  readonly doc: ProjectDocument;
  readonly solids: readonly LookAtSolid[];
  readonly targetSolids: readonly LookAtSolid[];
  readonly nodeIds: readonly NodeId[];
  readonly fallbackLabel?: string | undefined;
}): LookAtTarget | null {
  const { doc, solids, targetSolids, nodeIds, fallbackLabel } = input;
  const entries: { readonly center: Vec3; readonly label: string }[] = [];
  const seenHandles = new Set<string>();
  const coveredBodyIds = new Set<NodeId>();
  for (const solid of targetSolids) {
    if (seenHandles.has(solid.handleId)) continue;
    seenHandles.add(solid.handleId);
    const center = solidBoundsCenter(solid);
    if (!center) continue;
    entries.push({ center, label: bodyNameForSolid(doc, solid) });
    if (solid.bodyId) coveredBodyIds.add(solid.bodyId);
  }
  const seenNodes = new Set<NodeId>();
  for (const nodeId of nodeIds) {
    if (seenNodes.has(nodeId) || coveredBodyIds.has(nodeId)) continue;
    seenNodes.add(nodeId);
    const node = doc.nodes[nodeId];
    if (!node) continue;
    if (node.kind === 'body') {
      const hit = resolveOutlinerNodeTarget(doc, solids, nodeId);
      if (hit) entries.push({ center: hit.center, label: hit.label });
      continue;
    }
    const hit = resolveOutlinerNodeTarget(doc, solids, nodeId);
    if (hit) entries.push({ center: hit.center, label: hit.label });
  }
  if (entries.length === 0) return null;
  if (entries.length === 1 && entries[0]) {
    return { kind: 'point', center: roundVec(entries[0].center), label: entries[0].label };
  }
  const avg = averageCenters(entries.map((e) => e.center));
  return avg ? { kind: 'point', center: avg, label: fallbackLabel ?? 'selection' } : null;
}

/** Resolves what `Look at…` should aim the camera at and the transient pill target label. */
export function resolveLookAtTarget(input: ResolveLookAtInput): LookAtTarget {
  const {
    doc,
    solids,
    selectedSolids,
    selectedPointId,
    outlinerSelectedNodeId,
    outlinerSelectedNodeIds,
  } = input;
  if (selectedSolids.length === 1 && selectedSolids[0]) {
    const hit = resolveSingleModelRef(doc, solids, selectedSolids[0]);
    if (hit) return hit;
  } else if (selectedSolids.length > 1) {
    const hit = resolveMultiModelRefs(solids, selectedSolids);
    if (hit) return hit;
  }
  if (selectedPointId !== null && doc.activeSketchId !== null) {
    const sketch = doc.nodes[doc.activeSketchId];
    if (sketch?.kind === 'sketch') {
      const pt = sketch.entities[selectedPointId];
      if (pt?.kind === 'point') {
        const frame = sketchPlaneFrame(doc, sketch.planeId);
        return {
          kind: 'point',
          center: sketchToWorld({ x: pt.xMm, y: pt.yMm }, frame),
          label: 'Point',
        };
      }
    }
  }
  if (outlinerSelectedNodeIds && outlinerSelectedNodeIds.length > 0) {
    const hit = resolveMultiOutlinerLookAtTarget({
      doc,
      solids,
      targetSolids: [],
      nodeIds: outlinerSelectedNodeIds,
    });
    if (hit) return hit;
  }
  if (outlinerSelectedNodeId !== null) {
    const hit = resolveOutlinerNodeTarget(doc, solids, outlinerSelectedNodeId);
    if (hit) return hit;
  }
  return { kind: 'point', center: { x: 0, y: 0, z: 0 }, label: 'origin' };
}
