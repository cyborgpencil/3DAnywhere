import type { MeshRef } from '@3da/core';
import type { PolygonMesh } from './types';

/**
 * Copy-on-write store of immutable mesh snapshots keyed by `{ id, version }`.
 * Undo entries hold only `MeshRef`s; the heavy typed arrays stay here, outside Immer patches.
 */
export type MeshBinaryStore = {
  /** Stores a snapshot; the mesh must never be mutated afterwards. */
  readonly put: (ref: MeshRef, mesh: PolygonMesh) => void;
  readonly get: (ref: MeshRef) => PolygonMesh | undefined;
  readonly has: (ref: MeshRef) => boolean;
  /** Next unused version number for `id` (1 when the id is new). */
  readonly nextVersion: (id: string) => number;
  /** Ids that have at least one stored version. */
  readonly ids: () => readonly string[];
  /** Drops every snapshot that is not in `live`; returns how many were removed. */
  readonly collectGarbage: (live: Iterable<MeshRef>) => number;
  readonly clear: () => void;
  readonly size: () => number;
};

const key = (ref: MeshRef): string => `${ref.id}@${String(ref.version)}`;

export function createMeshBinaryStore(): MeshBinaryStore {
  const snapshots = new Map<string, PolygonMesh>();
  const highest = new Map<string, number>();
  return {
    put(ref, mesh) {
      snapshots.set(key(ref), mesh);
      highest.set(ref.id, Math.max(highest.get(ref.id) ?? 0, ref.version));
    },
    get: (ref) => snapshots.get(key(ref)),
    has: (ref) => snapshots.has(key(ref)),
    nextVersion: (id) => (highest.get(id) ?? 0) + 1,
    ids: () => [...highest.keys()],
    collectGarbage(live) {
      const keep = new Set<string>();
      for (const ref of live) keep.add(key(ref));
      let removed = 0;
      for (const k of [...snapshots.keys()]) {
        if (!keep.has(k)) {
          snapshots.delete(k);
          removed += 1;
        }
      }
      return removed;
    },
    clear() {
      snapshots.clear();
      highest.clear();
    },
    size: () => snapshots.size,
  };
}
