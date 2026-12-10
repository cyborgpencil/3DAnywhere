import type { MeshElementRef, MeshRemap } from './types';

/** The remap of an edit that changed nothing (every index maps to itself). */
export function identityRemap(
  vertexCount: number,
  edgeCount: number,
  faceCount: number,
): MeshRemap {
  const ident = (n: number): Int32Array => Int32Array.from({ length: n }, (_, i) => i);
  return { vertexMap: ident(vertexCount), edgeMap: ident(edgeCount), faceMap: ident(faceCount) };
}

/**
 * Carries a selection across an edit. Elements the edit deleted are dropped; the rest point at their
 * new indices and the new mesh version, so nothing dangles.
 */
export function remapElementRefs(
  refs: readonly MeshElementRef[],
  remap: MeshRemap,
  nextVersion: number,
): MeshElementRef[] {
  const out: MeshElementRef[] = [];
  for (const ref of refs) {
    const table =
      ref.element === 'vertex'
        ? remap.vertexMap
        : ref.element === 'edge'
          ? remap.edgeMap
          : remap.faceMap;
    const next = table[ref.index] ?? -1;
    if (next >= 0) out.push({ ...ref, index: next, meshVersion: nextVersion });
  }
  return out;
}
