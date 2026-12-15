import { parsePlyRaw } from '@3da/core';
import { ImportSafetyError, assertInputSize, assertTriangleCount } from '../safety/caps';
import type { ImportedMesh } from '../stl/stlCodec';

/** Parses a PLY mesh into mm triangles, rejecting point-cloud-only files with a clear hint. */
export function parsePlyMesh(bytes: Uint8Array, scaleMm = 1): ImportedMesh {
  assertInputSize(bytes, 'PLY');
  let raw: ReturnType<typeof parsePlyRaw>;
  try {
    raw = parsePlyRaw(bytes, scaleMm);
  } catch (error: unknown) {
    throw new ImportSafetyError(
      'corrupt',
      error instanceof Error ? error.message : 'PLY file could not be read.',
    );
  }
  if (!raw.indices || raw.indices.length < 3) {
    throw new ImportSafetyError(
      'corrupt',
      'PLY file contains points only (no triangle faces). Use Scan mode for point clouds.',
    );
  }
  const triangleCount = raw.indices.length / 3;
  assertTriangleCount(triangleCount);
  return {
    positionsMm: raw.positions,
    indices: raw.indices,
    triangleCount,
    unitsAssumed: 'mm',
  };
}
