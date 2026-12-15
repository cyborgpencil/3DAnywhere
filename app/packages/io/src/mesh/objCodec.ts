import { parseObjRaw } from '@3da/core';
import { ImportSafetyError, assertInputSize, assertTriangleCount } from '../safety/caps';
import type { ImportedMesh } from '../stl/stlCodec';

/** Parses an OBJ file into a triangle-indexed millimetre mesh, requiring at least one face. */
export function parseObjMesh(bytes: Uint8Array, scaleMm = 1): ImportedMesh {
  assertInputSize(bytes, 'OBJ');
  let raw: ReturnType<typeof parseObjRaw>;
  try {
    raw = parseObjRaw(bytes, scaleMm);
  } catch (error: unknown) {
    throw new ImportSafetyError(
      'corrupt',
      error instanceof Error ? error.message : 'OBJ file could not be read.',
    );
  }
  if (!raw.indices || raw.indices.length < 3) {
    throw new ImportSafetyError('corrupt', 'OBJ file contains no triangle faces.');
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
