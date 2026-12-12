import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import {
  deleteProjectFromScreen,
  openStoredProject,
  startNewProject,
} from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import {
  closeProjectScreen,
  getProjectScreenUiState,
  subscribeProjectScreenUi,
} from './projectScreenBus';
import {
  getLoadedProjectScreenFeature,
  loadProjectScreenFeature,
  type ProjectScreenFeatureModule,
} from './projectScreenFeatureLoader';
import { useProjectScreenData } from './useProjectScreenData';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Manages busy/error/refresh state and open/create/delete actions for AppProjectScreenOverlay. */
function useProjectScreenActions(open: boolean, runtime: AppRuntime) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState({ key: 0, skipPrepare: false });
  const pristineEmptyDocIdRef = useRef<string | null>(null);
  const includeUnsavedCurrent = pristineEmptyDocIdRef.current !== runtime.store.getDocument().id;
  const data = useProjectScreenData(open, runtime, refresh.key, {
    skipPrepare: refresh.skipPrepare,
    includeUnsavedCurrent,
  });

  useEffect(() => {
    if (!open) {
      setRefresh((prev) => (prev.skipPrepare ? { ...prev, skipPrepare: false } : prev));
      return;
    }
    setError(null);
  }, [open]);

  const run = (work: () => Promise<void>, fallback: string): void => {
    setBusy(true);
    setError(null);
    void work()
      .then(() => {
        pristineEmptyDocIdRef.current = null;
        closeProjectScreen();
      })
      .catch((cause: unknown) => {
        setError(messageOf(cause, fallback));
        setRefresh((prev) => ({ key: prev.key + 1, skipPrepare: false }));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const openProject = (id: string): void => {
    if (busy) return;
    if (id === runtime.store.getDocument().id) {
      closeProjectScreen();
      return;
    }
    run(() => openStoredProject(runtime, id), 'Could not open that project.');
  };
  const deleteProject = async (id: string): Promise<boolean> => {
    if (busy) return false;
    const card = data.projects.find((item) => item.id === id);
    if (card && (card.isSample || card.deletable === false)) return false;
    setBusy(true);
    setError(null);
    try {
      const result = await deleteProjectFromScreen(runtime, id);
      pristineEmptyDocIdRef.current = result.empty ? runtime.store.getDocument().id : null;
      setRefresh((prev) => ({ key: prev.key + 1, skipPrepare: true }));
      return true;
    } catch (cause: unknown) {
      setError(messageOf(cause, 'Could not delete that project.'));
      setRefresh((prev) => ({ key: prev.key + 1, skipPrepare: false }));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const createProject = (name: string): void => {
    run(() => startNewProject(runtime, name), 'Could not create the project.');
  };

  return { busy, error, data, openProject, createProject, deleteProject };
}

/** Lazily loads and shows the Project Screen when it is opened from Files or Settings. */
export function AppProjectScreenOverlay({
  runtime,
}: {
  readonly runtime: AppRuntime;
}): ReactElement | null {
  const ui = useSyncExternalStore(subscribeProjectScreenUi, getProjectScreenUiState);
  const open = isFeatureEnabled('projectScreen') && ui.open;
  const [mod, setMod] = useState<ProjectScreenFeatureModule | null>(() =>
    getLoadedProjectScreenFeature(),
  );
  const actions = useProjectScreenActions(open, runtime);

  useEffect(() => {
    if (!open || mod) return undefined;
    let cancelled = false;
    void loadProjectScreenFeature().then((loaded) => {
      if (!cancelled) setMod(() => loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [open, mod]);

  if (!open || !mod) return null;

  return (
    <mod.ProjectScreen
      projects={actions.data.projects}
      loading={actions.data.loading}
      currentName={runtime.store.getDocument().name}
      defaultNewName={actions.data.defaultNewName}
      busy={actions.busy}
      errorMessage={actions.error}
      now={actions.data.now}
      onOpen={actions.openProject}
      onCreate={actions.createProject}
      onDelete={actions.deleteProject}
      onClose={closeProjectScreen}
    />
  );
}
