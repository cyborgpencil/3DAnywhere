import { parseObjRaw } from '@3da/core';
import { ImportSafetyError, assertInputSize, assertTriangleCount } from '../safety/caps';
import { weldIndexedMesh } from './weldMesh';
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

/** Writes one or more triangle meshes as ASCII Wavefront OBJ in millimetres. */
export function writeObjMesh(
  meshes: readonly ImportedMesh[],
  objectNames?: readonly string[],
): Uint8Array {
  const lines: string[] = ['# Exported by 3DAnywhere (mm)'];
  let vertexOffset = 1;
  for (let m = 0; m < meshes.length; m += 1) {
    const mesh = meshes[m];
    if (!mesh) continue;
    const rawName = (objectNames?.[m] ?? `Part_${String(m + 1)}`).trim().replace(/\s+/g, '_');
    lines.push(`o ${rawName || `Part_${String(m + 1)}`}`);
    const welded = weldIndexedMesh(mesh);
    const pos = welded.positionsMm;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const x = (pos[i] ?? 0).toFixed(4);
      const y = (pos[i + 1] ?? 0).toFixed(4);
      const z = (pos[i + 2] ?? 0).toFixed(4);
      lines.push(`v ${x} ${y} ${z}`);
    }
    const idx = welded.indices;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = (idx[t] ?? 0) + vertexOffset;
      const b = (idx[t + 1] ?? 0) + vertexOffset;
      const c = (idx[t + 2] ?? 0) + vertexOffset;
      lines.push(`f ${String(a)} ${String(b)} ${String(c)}`);
    }
    vertexOffset += Math.floor(pos.length / 3);
  }
  return new TextEncoder().encode(`${lines.join('\n')}\n`);
}
