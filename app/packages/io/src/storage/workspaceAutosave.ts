import type { NodeId, ProjectWorkspace } from '@3da/core';
import { DEFAULT_AUTOSAVE_DEBOUNCE_MS, type ProjectStorage, type VisibilityTarget } from './types';

export type WorkspaceAutosave = {
  /** Records the open project's current workspace; written after the debounce. */
  readonly update: (projectId: NodeId, workspace: ProjectWorkspace) => void;
  /** Writes any pending workspace now (also runs when the page is hidden). */
  readonly flush: () => Promise<void>;
  /** Drops a pending write (for example when another project is opened). */
  readonly cancel: () => void;
  readonly dispose: () => void;
};

export type WorkspaceAutosaveOptions = {
  readonly storage: Pick<ProjectStorage, 'writeWorkspace'>;
  readonly debounceMs?: number | undefined;
  readonly visibilityTarget?: VisibilityTarget | null | undefined;
  readonly onError?: ((error: unknown) => void) | undefined;
};

/**
 * Saves the workspace section apart from the document: camera moves, mode or panel changes
 * rewrite only the small `workspace.json`, never a snapshot, so they never trigger recovery.
 */
export function createWorkspaceAutosave(options: WorkspaceAutosaveOptions): WorkspaceAutosave {
  const debounceMs = options.debounceMs ?? DEFAULT_AUTOSAVE_DEBOUNCE_MS;
  const visibility =
    options.visibilityTarget !== undefined
      ? options.visibilityTarget
      : typeof document !== 'undefined'
        ? document
        : null;
  let pending: { readonly projectId: NodeId; readonly workspace: ProjectWorkspace } | null = null;
  let lastWritten = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();

  const clearTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const flush = (): Promise<void> => {
    clearTimer();
    const next = pending;
    pending = null;
    if (next === null) return inFlight;
    const key = `${next.projectId}:${JSON.stringify(next.workspace)}`;
    if (key === lastWritten) return inFlight;
    lastWritten = key;
    inFlight = inFlight
      .then(() => options.storage.writeWorkspace(next.projectId, next.workspace))
      .catch((error: unknown) => {
        lastWritten = '';
        options.onError?.(error);
      });
    return inFlight;
  };
  const onVisibility = (): void => {
    if (visibility?.visibilityState === 'hidden') void flush();
  };
  visibility?.addEventListener('visibilitychange', onVisibility);

  return {
    update: (projectId, workspace) => {
      if (pending !== null && pending.projectId !== projectId) void flush();
      pending = { projectId, workspace };
      clearTimer();
      timer = setTimeout(() => {
        void flush();
      }, debounceMs);
    },
    flush,
    cancel: () => {
      clearTimer();
      pending = null;
    },
    dispose: () => {
      clearTimer();
      visibility?.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
