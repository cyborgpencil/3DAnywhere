import { fromTriangles } from './polygonMesh';
import type { PolygonMesh } from './types';
import { weldVertices } from './weld';

/**
 * Converts a triangle soup (B-rep tessellation or imported STL/3MF) into a welded editable
 * `PolygonMesh` so edge loops, extrude, and subdivision share topological vertices.
 */
export function polygonMeshFromTessellation(
  positionsMm: Float32Array,
  indices: Uint32Array,
  weldToleranceMm = 1e-4,
): PolygonMesh {
  const raw = fromTriangles(positionsMm, indices);
  if (weldToleranceMm <= 0) return raw;
  return weldVertices(raw, weldToleranceMm).mesh;
}
