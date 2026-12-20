import type { Feature, NodeId, Vec3, Vec3Mm } from '@3da/core';
import type { ToolPreviewTone, WorldSolidMesh } from '@3da/render';

/** A Part tool session outside the model workspace (Split, Move) that drives the tool-body overlay. */
export type ExternalToolPreviewSession = {
  readonly editingFeatureId: NodeId | null;
  readonly editingInstanceId?: NodeId | null | undefined;
  readonly tone: ToolPreviewTone | null;
  /** Optional pre-tessellated solid meshes (Move ghost reuses body geometry without copying buffers). */
  readonly meshes?: readonly { readonly mesh: WorldSolidMesh['mesh'] }[] | undefined;
  /** Optional subtractive cut ghost meshes shown in coral over additive previews. */
  readonly cutMeshes?: readonly { readonly mesh: WorldSolidMesh['mesh'] }[] | undefined;
  /** Optional world-space offset applied on the preview mesh transform. */
  readonly offsetMm?: Vec3Mm | undefined;
  /** Optional Euler XYZ rotation angles (deg) applied around `pivotMm` before `offsetMm`. */
  readonly rotationDeg?: Vec3 | undefined;
  /** Optional scale factor applied around `pivotMm`. */
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | undefined;
  /** Optional preview feature list (e.g. re-editing a Move row on an imported body without kernel rebuild). */
  readonly overrideFeatures?: readonly Feature[] | undefined;
};

export type ExternalToolPreviewStore = {
  readonly get: () => ExternalToolPreviewSession | null;
  readonly set: (session: ExternalToolPreviewSession | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

function meshesEqual(
  a: ExternalToolPreviewSession['meshes'],
  b: ExternalToolPreviewSession['meshes'],
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((item, i) => item.mesh === b[i]?.mesh);
}

function vec3sEqual(a: Vec3Mm | undefined, b: Vec3Mm | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

/** Small external store so the model workspace can show Split and Move ghosts without a hook cycle. */
export function createExternalToolPreviewStore(): ExternalToolPreviewStore {
  let current: ExternalToolPreviewSession | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      const same =
        next === current ||
        (next !== null &&
          current !== null &&
          next.editingFeatureId === current.editingFeatureId &&
          (next.editingInstanceId ?? null) === (current.editingInstanceId ?? null) &&
          next.tone === current.tone &&
          meshesEqual(next.meshes, current.meshes) &&
          meshesEqual(next.cutMeshes, current.cutMeshes) &&
          vec3sEqual(next.offsetMm, current.offsetMm) &&
          vec3sEqual(next.rotationDeg, current.rotationDeg) &&
          vec3sEqual(next.scale, current.scale) &&
          vec3sEqual(next.pivotMm, current.pivotMm) &&
          next.overrideFeatures === current.overrideFeatures);
      if (same) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
