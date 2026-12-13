import { useEffect, type RefObject } from 'react';
import { isFeatureEnabled } from '@3da/core';
import type { AppRuntime } from '../runtime';
import {
  THUMBNAIL_DEBOUNCE_MS,
  registerThumbnailRoot,
  saveOpenProjectThumbnailThrottled,
} from './projectThumbnails';

/**
 * Keeps the open project's thumbnail fresh: a few seconds after the last edit (at most every 15 s)
 * and when the tab is hidden. Capture runs off the edit path, so editing, picking and rendering
 * are unchanged. It does nothing while the `projectScreen` flag is off.
 */
export function useProjectThumbnailAutosave(
  runtime: AppRuntime,
  canvasRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    registerThumbnailRoot(canvasRef.current);
    return () => {
      registerThumbnailRoot(null);
    };
  }, [canvasRef]);

  useEffect(() => {
    if (!isFeatureEnabled('projectScreen')) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const unsubscribe = runtime.store.on('change', (event) => {
      if (event.source === 'reset' || event.source === 'transient') return;
      clear();
      timer = setTimeout(() => {
        timer = null;
        void saveOpenProjectThumbnailThrottled(runtime);
      }, THUMBNAIL_DEBOUNCE_MS);
    });
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden' && timer !== null) {
        clear();
        void saveOpenProjectThumbnailThrottled(runtime);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clear();
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [runtime]);
}
