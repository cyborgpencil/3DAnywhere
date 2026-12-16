import type { NodeId } from '@3da/core';

/** Builds the retained scene handle ID for a polygon mesh body. */
export function meshHandleId(bodyId: NodeId): string {
  return `mesh:${bodyId}`;
}

/** Extracts the `NodeId` from a `mesh:<id>` handle ID, or returns `null`. */
export function parseMeshBodyId(handleId: string): NodeId | null {
  return handleId.startsWith('mesh:') ? handleId.slice(5) : null;
}
