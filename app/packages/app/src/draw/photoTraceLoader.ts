import type * as PhotoTraceFeature from '../../../features/photo-trace/src/index';

export type PhotoTraceModule = typeof PhotoTraceFeature;

let cached: PhotoTraceModule | null = null;
let loading: Promise<PhotoTraceModule> | null = null;

export function getLoadedPhotoTraceModule(): PhotoTraceModule | null {
  return cached;
}

/** Lazily loads `@3da/feature-photo-trace` (and `photo-calibration`) only when opened. */
export async function loadPhotoTraceModule(): Promise<PhotoTraceModule> {
  if (cached) return cached;
  loading ??= import('../../../features/photo-trace/src/index').then((mod) => {
    cached = mod;
    return mod;
  });
  return loading;
}
