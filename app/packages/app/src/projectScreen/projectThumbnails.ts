import { isFeatureEnabled } from '@3da/core';
import type { AppRuntime } from '../runtime';
import { loadProjectScreenFeature } from './projectScreenFeatureLoader';

/** Debounce after the last edit before the thumbnail is refreshed, and the least gap between auto captures. */
export const THUMBNAIL_DEBOUNCE_MS = 5_000;
export const THUMBNAIL_MIN_INTERVAL_MS = 15_000;

let viewportRoot: Element | null = null;
let lastCaptureAt = 0;

/** The App registers the canvas container once so non-React code can capture the viewport. */
export function registerThumbnailRoot(root: Element | null): void {
  viewportRoot = root;
}

/**
 * Captures the viewport and stores it as the open project's thumbnail. Best effort: it never
 * throws, does nothing without a registered viewport or when the project is not stored yet, and
 * keeps the previous thumbnail when the canvas is empty.
 */
export async function saveOpenProjectThumbnail(runtime: AppRuntime): Promise<boolean> {
  if (!isFeatureEnabled('projectScreen') || viewportRoot === null) return false;
  try {
    const feature = await loadProjectScreenFeature();
    const bytes = await feature.captureProjectThumbnail(viewportRoot);
    if (bytes === null) return false;
    await runtime.storage.writeThumbnail(runtime.store.getDocument().id, bytes);
    lastCaptureAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

/** Like `saveOpenProjectThumbnail`, but skipped when one was written less than 15 s ago. */
export async function saveOpenProjectThumbnailThrottled(runtime: AppRuntime): Promise<boolean> {
  if (Date.now() - lastCaptureAt < THUMBNAIL_MIN_INTERVAL_MS) return false;
  return saveOpenProjectThumbnail(runtime);
}
