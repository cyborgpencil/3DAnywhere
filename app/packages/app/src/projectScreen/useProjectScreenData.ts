import { useEffect, useState } from 'react';
import type { AppRuntime } from '../runtime';
import {
  blankProjectScreenData,
  collectProjectCards,
  type ProjectScreenData,
} from './projectScreenData';
import { loadProjectScreenFeature } from './projectScreenFeatureLoader';
import { saveOpenProjectThumbnail } from './projectThumbnails';

export type { ProjectScreenData };

/** The open project is being left for the list: save its pending edits, then refresh its thumbnail. */
async function prepareProjectScreen(runtime: AppRuntime): Promise<void> {
  try {
    await runtime.launch.flushAutosave('manual');
    await runtime.workspace.flush();
    await saveOpenProjectThumbnail(runtime);
  } catch {
    // The list still opens; the card just keeps its previous picture.
  }
}

export type UseProjectScreenDataOptions = {
  readonly skipPrepare?: boolean | undefined;
  readonly includeUnsavedCurrent?: boolean | undefined;
};

/** Loads the project list (and thumbnails) each time the screen opens; revokes picture URLs on close. */
export function useProjectScreenData(
  open: boolean,
  runtime: AppRuntime,
  reloadKey: number,
  options?: UseProjectScreenDataOptions,
): ProjectScreenData {
  const skipPrepare = options?.skipPrepare ?? false;
  const includeUnsavedCurrent = options?.includeUnsavedCurrent ?? true;
  const [data, setData] = useState<ProjectScreenData>(() => blankProjectScreenData());
  useEffect(() => {
    if (!open) return undefined;
    const state = { cancelled: false };
    const urls: string[] = [];
    setData(blankProjectScreenData());
    void (async () => {
      const feature = await loadProjectScreenFeature();
      if (!skipPrepare) {
        await prepareProjectScreen(runtime);
      }
      const next = await collectProjectCards(runtime, feature, urls, { includeUnsavedCurrent });
      if (!state.cancelled) setData(next);
    })().catch(() => {
      if (!state.cancelled) setData((prev) => ({ ...prev, loading: false }));
    });
    return () => {
      state.cancelled = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [open, runtime, reloadKey, skipPrepare, includeUnsavedCurrent]);
  return data;
}
