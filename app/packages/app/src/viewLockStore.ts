import type { DocumentStore, ProjectDocument, Unsubscribe } from '@3da/core';
import type { CubeFace } from '../../features/view-cube/src/index';

export type ViewLockStore = {
  readonly getLockedFace: () => CubeFace | null;
  readonly setLockedFace: (face: CubeFace | null) => void;
  readonly clearAll: () => void;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

/** Tab key for per-tab view lock (active sketch tab, or active part/component tab). */
export function activeViewTabKey(doc: ProjectDocument): string {
  return doc.activeSketchId !== null
    ? `sketch:${doc.activeSketchId}`
    : `part:${doc.activeComponentId}`;
}

/** Ephemeral per-tab view lock state (never persisted in ProjectDocument or `.3da`). */
export function createViewLockStore(store: DocumentStore): ViewLockStore {
  const locksByTab = new Map<string, CubeFace>();
  const listeners = new Set<() => void>();

  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  store.on('change', ({ document, previousDocument }) => {
    if (document.id !== previousDocument.id) {
      locksByTab.clear();
      notify();
      return;
    }
    if (
      document.activeSketchId !== null &&
      document.activeSketchId !== previousDocument.activeSketchId
    ) {
      locksByTab.delete(`sketch:${document.activeSketchId}`);
      notify();
      return;
    }
    if (activeViewTabKey(document) !== activeViewTabKey(previousDocument)) {
      notify();
    }
  });

  return {
    getLockedFace: () => locksByTab.get(activeViewTabKey(store.getDocument())) ?? null,
    setLockedFace: (face) => {
      const key = activeViewTabKey(store.getDocument());
      const prev = locksByTab.get(key) ?? null;
      if (prev === face) return;
      if (face === null) locksByTab.delete(key);
      else locksByTab.set(key, face);
      notify();
    },
    clearAll: () => {
      if (locksByTab.size === 0) return;
      locksByTab.clear();
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
