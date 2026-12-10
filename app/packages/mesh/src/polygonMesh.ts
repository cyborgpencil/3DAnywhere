import { MESH_TRIANGLE_CAP, MESH_TRIANGLE_WARN } from '@3da/core';
import { MeshError, type PolygonMesh, type TriangleIndex } from './types';

export function vertexCountOf(mesh: PolygonMesh): number {
  return mesh.positionsMm.length / 3;
}

export function faceCountOf(mesh: PolygonMesh): number {
  return mesh.faceOffsets.length - 1;
}

/** Number of triangles the mesh turns into (an n-gon is `n - 2` triangles). */
export function triangleCountOf(mesh: PolygonMesh): number {
  return Math.max(0, mesh.faceIndices.length - 2 * faceCountOf(mesh));
}

export type TriangleBudget = 'ok' | 'warn' | 'refuse';

/** Classifies a projected triangle count against the 500k warning and 2M hard cap. */
export function checkTriangleBudget(triangleCount: number): TriangleBudget {
  if (triangleCount > MESH_TRIANGLE_CAP) return 'refuse';
  return triangleCount > MESH_TRIANGLE_WARN ? 'warn' : 'ok';
}

function checkFaces(faceOffsets: Uint32Array, faceIndices: Uint32Array, vertexCount: number): void {
  if (faceOffsets.length < 1 || faceOffsets[0] !== 0) {
    throw new MeshError('invalid', 'Face offsets must start at 0.');
  }
  if (faceOffsets[faceOffsets.length - 1] !== faceIndices.length) {
    throw new MeshError('invalid', 'Face offsets do not match the corner list.');
  }
  for (let f = 0; f + 1 < faceOffsets.length; f += 1) {
    const size = (faceOffsets[f + 1] ?? 0) - (faceOffsets[f] ?? 0);
    if (size < 3) throw new MeshError('invalid', 'Every face needs at least 3 corners.');
  }
  for (const index of faceIndices) {
    if (index >= vertexCount)
      throw new MeshError('invalid', 'A face corner points past the vertices.');
  }
}

/** Builds a mesh and validates its arrays; throws `MeshError('invalid')` on bad input. */
export function createPolygonMesh(
  positionsMm: Float32Array,
  faceOffsets: Uint32Array,
  faceIndices: Uint32Array,
): PolygonMesh {
  if (positionsMm.length % 3 !== 0) {
    throw new MeshError('invalid', 'Positions must hold 3 values per vertex.');
  }
  for (const value of positionsMm) {
    if (!Number.isFinite(value)) throw new MeshError('invalid', 'Positions must be finite.');
  }
  checkFaces(faceOffsets, faceIndices, positionsMm.length / 3);
  const mesh: PolygonMesh = { positionsMm, faceOffsets, faceIndices };
  if (checkTriangleBudget(triangleCountOf(mesh)) === 'refuse') {
    throw new MeshError('too-large', 'The mesh has more triangles than Mesh Mode allows.');
  }
  return mesh;
}

/** Wraps a triangle soup (for example an imported STL or a tessellated solid) as a polygon mesh. */
export function fromTriangles(positionsMm: Float32Array, indices: Uint32Array): PolygonMesh {
  if (indices.length % 3 !== 0) throw new MeshError('invalid', 'Triangle indices come in threes.');
  const faces = indices.length / 3;
  const offsets = new Uint32Array(faces + 1);
  for (let f = 0; f <= faces; f += 1) offsets[f] = f * 3;
  return createPolygonMesh(positionsMm, offsets, Uint32Array.from(indices));
}

/** Face corner vertex indices of face `face`. */
export function faceCorners(mesh: PolygonMesh, face: number): Uint32Array {
  return mesh.faceIndices.subarray(mesh.faceOffsets[face] ?? 0, mesh.faceOffsets[face + 1] ?? 0);
}

/** Unit normal of a face by Newell's method; zero vector for a degenerate face. */
export function faceNormal(mesh: PolygonMesh, face: number): readonly [number, number, number] {
  const corners = faceCorners(mesh, face);
  const p = mesh.positionsMm;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = (corners[i] ?? 0) * 3;
    const b = (corners[(i + 1) % corners.length] ?? 0) * 3;
    const ax = p[a] ?? 0;
    const ay = p[a + 1] ?? 0;
    const az = p[a + 2] ?? 0;
    const bx = p[b] ?? 0;
    const by = p[b + 1] ?? 0;
    const bz = p[b + 2] ?? 0;
    nx += (ay - by) * (az + bz);
    ny += (az - bz) * (ax + bx);
    nz += (ax - bx) * (ay + by);
  }
  const len = Math.hypot(nx, ny, nz);
  return len < 1e-12 ? [0, 0, 0] : [nx / len, ny / len, nz / len];
}

/** Axis-aligned bounds in mm, or `null` for an empty mesh. */
export function meshBounds(
  mesh: PolygonMesh,
): { readonly min: readonly number[]; readonly max: readonly number[] } | null {
  const p = mesh.positionsMm;
  if (p.length === 0) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 1) {
    const axis = i % 3;
    const value = p[i] ?? 0;
    if (value < (min[axis] ?? 0)) min[axis] = value;
    if (value > (max[axis] ?? 0)) max[axis] = value;
  }
  return { min, max };
}

function cross2(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function insideTriangle(
  pts: readonly (readonly [number, number])[],
  a: number,
  b: number,
  c: number,
  p: number,
): boolean {
  const [ax, ay] = pts[a] ?? [0, 0];
  const [bx, by] = pts[b] ?? [0, 0];
  const [cx, cy] = pts[c] ?? [0, 0];
  const [px, py] = pts[p] ?? [0, 0];
  return (
    cross2(ax, ay, bx, by, px, py) >= 0 &&
    cross2(bx, by, cx, cy, px, py) >= 0 &&
    cross2(cx, cy, ax, ay, px, py) >= 0
  );
}

/** Projects an n-gon onto the plane most perpendicular to its normal. */
function projectFace(mesh: PolygonMesh, face: number): readonly (readonly [number, number])[] {
  const [nx, ny, nz] = faceNormal(mesh, face);
  const drop =
    Math.abs(nx) >= Math.abs(ny) && Math.abs(nx) >= Math.abs(nz)
      ? 0
      : Math.abs(ny) >= Math.abs(nz)
        ? 1
        : 2;
  const sign = (drop === 0 ? nx : drop === 1 ? ny : nz) < 0 ? -1 : 1;
  return Array.from(faceCorners(mesh, face), (v): readonly [number, number] => {
    const x = mesh.positionsMm[v * 3] ?? 0;
    const y = mesh.positionsMm[v * 3 + 1] ?? 0;
    const z = mesh.positionsMm[v * 3 + 2] ?? 0;
    if (drop === 0) return [y * sign, z];
    if (drop === 1) return [z * sign, x];
    return [x * sign, y];
  });
}

function earClip(pts: readonly (readonly [number, number])[]): number[] {
  const ring = pts.map((_, i) => i);
  const out: number[] = [];
  let guard = ring.length * ring.length;
  while (ring.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[(i + ring.length - 1) % ring.length] ?? 0;
      const b = ring[i] ?? 0;
      const c = ring[(i + 1) % ring.length] ?? 0;
      const [ax, ay] = pts[a] ?? [0, 0];
      const [bx, by] = pts[b] ?? [0, 0];
      const [cx, cy] = pts[c] ?? [0, 0];
      if (cross2(ax, ay, bx, by, cx, cy) <= 0) continue;
      const blocked = ring.some(
        (p) => p !== a && p !== b && p !== c && insideTriangle(pts, a, b, c, p),
      );
      if (blocked) continue;
      out.push(a, b, c);
      ring.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  for (let i = 1; i + 1 < ring.length; i += 1)
    out.push(ring[0] ?? 0, ring[i] ?? 0, ring[i + 1] ?? 0);
  return out;
}

/** Triangulates every face (triangles as is, n-gons by ear clipping) and maps triangles back to faces. */
export function triangulate(mesh: PolygonMesh): TriangleIndex {
  const faces = faceCountOf(mesh);
  const indices = new Uint32Array(triangleCountOf(mesh) * 3);
  const triToFace = new Uint32Array(triangleCountOf(mesh));
  let tri = 0;
  for (let f = 0; f < faces; f += 1) {
    const corners = faceCorners(mesh, f);
    const local = corners.length === 3 ? [0, 1, 2] : earClip(projectFace(mesh, f));
    for (let i = 0; i + 2 < local.length; i += 3) {
      indices[tri * 3] = corners[local[i] ?? 0] ?? 0;
      indices[tri * 3 + 1] = corners[local[i + 1] ?? 0] ?? 0;
      indices[tri * 3 + 2] = corners[local[i + 2] ?? 0] ?? 0;
      triToFace[tri] = f;
      tri += 1;
    }
  }
  return { indices, triToFace };
}
