import {
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Uint32BufferAttribute,
  type Box3,
} from 'three';
import { solidPickMetadata } from './solidPickIndex';
import { EDGE_THRESHOLD_DEG, MAX_MAIN_THREAD_EDGES_TRIANGLES } from './worldLook';
import type { ModelSelectionRef, WorldSolidMesh, WorldSolidMeshData } from './worldSolids';

/** Which kind of element a click picks in Part mode (the selection bar). */
export type SelectMode = 'auto' | 'body' | 'vertex' | 'edge' | 'face';

/** Flat xyz point lists and segment-pair lists for one body's selection marks. */
export type BodySelectionMarks = {
  readonly handleId: string;
  /** Every B-rep vertex of the body, drawn as small dots in Vertex mode. */
  readonly vertexDots: Float32Array;
  readonly selectedVertices: Float32Array;
  readonly hoveredVertices: Float32Array;
  readonly selectedEdges: Float32Array;
  readonly hoveredEdges: Float32Array;
  /** End points of selected edges (small ringed dots). */
  readonly selectedEdgeEnds: Float32Array;
  /** Face-center dots for polygon meshes in Face selection mode. */
  readonly faceCenterDots: Float32Array;
  readonly selectedFaceOutline: Float32Array;
  readonly hoveredFaceOutline: Float32Array;
  /** Whole-body edge outline drawn in Blender orange when the body is selected. */
  readonly selectedBodyOutline: Float32Array;
};

const EMPTY = new Float32Array(0);
const computedBodyEdgeCache = new WeakMap<WorldSolidMeshData, Float32Array>();

function boxOutlineSegments(box: Box3): Float32Array {
  if (box.isEmpty()) return EMPTY;
  const { x: x0, y: y0, z: z0 } = box.min;
  const { x: x1, y: y1, z: z1 } = box.max;
  return new Float32Array([
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y0,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1,
    x0,
    y1,
    z1,
    x0,
    y0,
    z1,
    x0,
    y0,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z0,
    x1,
    y0,
    z1,
    x1,
    y1,
    z0,
    x1,
    y1,
    z1,
    x0,
    y1,
    z0,
    x0,
    y1,
    z1,
  ]);
}

/**
 * Returns segment-pair outline positions for a body: kernel B-rep edges, bounding-box wireframe
 * for large edge-less meshes (`> MAX_MAIN_THREAD_EDGES_TRIANGLES`), or cached `EdgesGeometry`.
 */
export function bodyOutlineSegments(solid: WorldSolidMesh): Float32Array {
  const edges = solid.mesh.edgePositionsMm;
  if (edges !== undefined && edges.length >= 6) return edges;
  const cached = computedBodyEdgeCache.get(solid.mesh);
  if (cached !== undefined) return cached;
  const { positionsMm, indices } = solid.mesh;
  if (positionsMm.length < 9 || indices.length < 3) {
    computedBodyEdgeCache.set(solid.mesh, EMPTY);
    return EMPTY;
  }
  if (Math.floor(indices.length / 3) > MAX_MAIN_THREAD_EDGES_TRIANGLES) {
    const out = boxOutlineSegments(solidPickMetadata(solid.mesh).boundingBox);
    computedBodyEdgeCache.set(solid.mesh, out);
    return out;
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positionsMm, 3));
  geom.setIndex(new Uint32BufferAttribute(indices, 1));
  const edgeGeom = new EdgesGeometry(geom, EDGE_THRESHOLD_DEG);
  geom.dispose();
  const attr = edgeGeom.getAttribute('position');
  const out = attr.count >= 2 ? new Float32Array(attr.array) : EMPTY;
  edgeGeom.dispose();
  computedBodyEdgeCache.set(solid.mesh, out);
  return out;
}

function pickRefs(
  refs: readonly ModelSelectionRef[],
  handleId: string,
  kind: ModelSelectionRef['kind'],
): ModelSelectionRef[] {
  return refs.filter((r) => r.handleId === handleId && r.kind === kind);
}

function vertexPoints(verts: Float32Array, refs: readonly ModelSelectionRef[]): Float32Array {
  if (refs.length === 0) return EMPTY;
  const out: number[] = [];
  for (const ref of refs) {
    const i = (ref.vertexId ?? -1) * 3;
    if (i < 0 || i + 2 >= verts.length) continue;
    out.push(verts[i] ?? 0, verts[i + 1] ?? 0, verts[i + 2] ?? 0);
  }
  return new Float32Array(out);
}

/** Segment pairs of the given edges (edge data is stored as segment pairs). */
export function edgeSegments(solid: WorldSolidMesh, edgeIds: readonly number[]): Float32Array {
  const pos = solid.mesh.edgePositionsMm;
  const groups = solid.mesh.edgeGroups;
  if (pos === undefined || groups === undefined || edgeIds.length === 0) return EMPTY;
  const wanted = new Set(edgeIds);
  const out: number[] = [];
  for (const group of groups) {
    if (!wanted.has(group.edgeId)) continue;
    const end = Math.min((group.start + group.count) * 3, pos.length);
    for (let i = group.start * 3; i < end; i += 1) out.push(pos[i] ?? 0);
  }
  return new Float32Array(out);
}

/** First and last point of each given edge. */
function edgeEnds(solid: WorldSolidMesh, edgeIds: readonly number[]): Float32Array {
  const pos = solid.mesh.edgePositionsMm;
  const groups = solid.mesh.edgeGroups;
  if (pos === undefined || groups === undefined || edgeIds.length === 0) return EMPTY;
  const out: number[] = [];
  for (const group of groups) {
    if (!edgeIds.includes(group.edgeId) || group.count <= 0) continue;
    for (const p of [group.start, group.start + group.count - 1]) {
      out.push(pos[p * 3] ?? 0, pos[p * 3 + 1] ?? 0, pos[p * 3 + 2] ?? 0);
    }
  }
  return new Float32Array(out);
}

/**
 * Boundary of the given faces as segment pairs: triangle sides used by only one triangle
 * of the face (the kernel shares vertex indices inside a face).
 */
export function faceOutline(solid: WorldSolidMesh, faceIds: readonly number[]): Float32Array {
  const groups = solid.mesh.faceGroups;
  if (groups === undefined || faceIds.length === 0) return EMPTY;
  const { indices, positionsMm } = solid.mesh;
  const out: number[] = [];
  for (const group of groups) {
    if (!faceIds.includes(group.faceId)) continue;
    const sides = new Map<string, [number, number, number]>();
    for (let t = group.start; t < group.start + group.count; t += 1) {
      for (let k = 0; k < 3; k += 1) {
        const a = indices[t * 3 + k] ?? 0;
        const b = indices[t * 3 + ((k + 1) % 3)] ?? 0;
        const key = a < b ? `${String(a)}_${String(b)}` : `${String(b)}_${String(a)}`;
        const seen = sides.get(key);
        if (seen) seen[2] += 1;
        else sides.set(key, [a, b, 1]);
      }
    }
    for (const [a, b, uses] of sides.values()) {
      if (uses !== 1) continue;
      for (const v of [a, b]) {
        out.push(positionsMm[v * 3] ?? 0, positionsMm[v * 3 + 1] ?? 0, positionsMm[v * 3 + 2] ?? 0);
      }
    }
  }
  return new Float32Array(out);
}

function ids(refs: readonly ModelSelectionRef[], key: 'faceId' | 'edgeId'): number[] {
  return refs.map((r) => r[key]).filter((v): v is number => v !== undefined);
}

/** True when the body has nothing to draw. */
export function marksEmpty(m: BodySelectionMarks): boolean {
  return (
    m.vertexDots.length +
      m.selectedVertices.length +
      m.hoveredVertices.length +
      m.selectedEdges.length +
      m.hoveredEdges.length +
      m.faceCenterDots.length +
      m.selectedFaceOutline.length +
      m.hoveredFaceOutline.length +
      m.selectedBodyOutline.length ===
    0
  );
}

/** Works out the vertex, edge and face marks (designed looks) for one body. */
export function bodySelectionMarks(
  solid: WorldSolidMesh,
  mode: SelectMode,
  selected: readonly ModelSelectionRef[],
  hovered: readonly ModelSelectionRef[],
): BodySelectionMarks {
  const h = solid.handleId;
  const isBodySelected =
    !solid.preview && selected.some((r) => r.handleId === h && r.kind === 'body');
  const needVerts =
    mode === 'vertex' ||
    selected.some((r) => r.handleId === h && r.kind === 'vertex') ||
    hovered.some((r) => r.handleId === h && r.kind === 'vertex');
  const verts = needVerts && !solid.preview ? solidPickMetadata(solid.mesh).verticesMm : EMPTY;
  const selEdgeIds = ids(pickRefs(selected, h, 'edge'), 'edgeId');
  const selFaceIds = ids(pickRefs(selected, h, 'face'), 'faceId');
  const hovEdgeIds = ids(pickRefs(hovered, h, 'edge'), 'edgeId').filter(
    (id) => !selEdgeIds.includes(id),
  );
  const hovFaceIds = ids(pickRefs(hovered, h, 'face'), 'faceId').filter(
    (id) => !selFaceIds.includes(id),
  );
  return {
    handleId: h,
    vertexDots: mode === 'vertex' ? verts : EMPTY,
    selectedVertices: vertexPoints(verts, pickRefs(selected, h, 'vertex')),
    hoveredVertices: vertexPoints(verts, pickRefs(hovered, h, 'vertex')),
    selectedEdges: edgeSegments(solid, selEdgeIds),
    hoveredEdges: edgeSegments(solid, hovEdgeIds),
    selectedEdgeEnds: edgeEnds(solid, selEdgeIds),
    faceCenterDots:
      mode === 'face' && !solid.preview && !solid.ghost && solid.mesh.faceCentersMm
        ? solid.mesh.faceCentersMm
        : EMPTY,
    selectedFaceOutline: faceOutline(solid, selFaceIds),
    hoveredFaceOutline: faceOutline(solid, hovFaceIds),
    selectedBodyOutline: isBodySelected ? bodyOutlineSegments(solid) : EMPTY,
  };
}
