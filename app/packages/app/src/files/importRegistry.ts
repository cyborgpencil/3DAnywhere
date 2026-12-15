import type { NodeId } from '@3da/core';
import type { ImportedMesh } from '@3da/io';
import type { WorldSolidMesh } from '@3da/render';

export type ImportFormat = 'stl' | '3mf' | 'step' | 'iges';

export type ImportedBodyRecord = {
  readonly bodyId: NodeId;
  readonly format: ImportFormat;
  readonly fileName: string;
  readonly mesh: ImportedMesh;
  readonly sourceBytes: Uint8Array;
  readonly kernelHandleId?: string | undefined;
  readonly kernelMesh?: WorldSolidMesh['mesh'] | undefined;
};

const listeners = new Set<() => void>();
let records: readonly ImportedBodyRecord[] = [];

function notify(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}

/** Returns the imported bodies currently attached to the open project. */
export function getImportedBodies(): readonly ImportedBodyRecord[] {
  return records;
}

/** Replaces the imported-body registry (used when opening or creating a project). */
export function setImportedBodies(next: readonly ImportedBodyRecord[]): void {
  records = next;
  notify();
}

/** Adds or replaces one imported body record. */
export function upsertImportedBody(record: ImportedBodyRecord): void {
  records = [...records.filter((item) => item.bodyId !== record.bodyId), record];
  notify();
}

/** Subscribes to import-registry changes. */
export function subscribeImportedBodies(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Builds a world-solid mesh from an imported body, preserving OCCT normals/edges when present. */
export function importedBodyToSolid(record: ImportedBodyRecord): WorldSolidMesh {
  if (record.kernelMesh) {
    return {
      handleId: record.kernelHandleId ?? record.bodyId,
      featureId: null,
      mesh: record.kernelMesh,
    };
  }
  const { mesh } = record;
  const normals = new Float32Array(mesh.positionsMm.length);
  const p = mesh.positionsMm;
  const idx = mesh.indices;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ia = idx[t] ?? 0;
    const ib = idx[t + 1] ?? 0;
    const ic = idx[t + 2] ?? 0;
    const ax = p[ia * 3] ?? 0;
    const ay = p[ia * 3 + 1] ?? 0;
    const az = p[ia * 3 + 2] ?? 0;
    const bx = p[ib * 3] ?? 0;
    const by = p[ib * 3 + 1] ?? 0;
    const bz = p[ib * 3 + 2] ?? 0;
    const cx = p[ic * 3] ?? 0;
    const cy = p[ic * 3 + 1] ?? 0;
    const cz = p[ic * 3 + 2] ?? 0;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    for (const index of [ia, ib, ic]) {
      normals[index * 3] = nx;
      normals[index * 3 + 1] = ny;
      normals[index * 3 + 2] = nz;
    }
  }
  return {
    handleId: record.kernelHandleId ?? record.bodyId,
    featureId: null,
    mesh: {
      positionsMm: mesh.positionsMm,
      normals,
      indices: mesh.indices,
      triangleCount: mesh.triangleCount,
    },
  };
}
