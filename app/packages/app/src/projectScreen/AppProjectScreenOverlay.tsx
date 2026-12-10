import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { isFeatureEnabled } from '@3da/core';
import { openStoredProject, startNewProject } from '../files/projectFileActions';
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const data = useProjectScreenData(open, runtime, reloadKey);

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

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  if (!open || !mod) return null;

  const run = (work: () => Promise<void>, fallback: string): void => {
    setBusy(true);
    setError(null);
    void work()
      .then(() => {
        closeProjectScreen();
      })
      .catch((cause: unknown) => {
        setError(messageOf(cause, fallback));
        setReloadKey((key) => key + 1);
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

  return (
    <mod.ProjectScreen
      projects={data.projects}
      loading={data.loading}
      currentName={runtime.store.getDocument().name}
      defaultNewName={data.defaultNewName}
      busy={busy}
      errorMessage={error}
      now={data.now}
      onOpen={openProject}
      onCreate={(name) => {
        run(() => startNewProject(runtime, name), 'Could not create the project.');
      }}
      onClose={closeProjectScreen}
    />
  );
}
