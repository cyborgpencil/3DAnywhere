import type { NodeId } from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';

/** A Part tool session that lives outside the model workspace (Split) and still wants the tool-body overlay. */
export type ExternalToolPreviewSession = {
  readonly editingFeatureId: NodeId | null;
  readonly tone: ToolPreviewTone | null;
};

export type ExternalToolPreviewStore = {
  readonly get: () => ExternalToolPreviewSession | null;
  readonly set: (session: ExternalToolPreviewSession | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

/** Small external store so the model workspace can show Split's whole-body ghost without a hook cycle. */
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
          next.tone === current.tone);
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
