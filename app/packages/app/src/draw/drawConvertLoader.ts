import type { NodeId } from '@3da/core';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';

/** Lazily loads `drawConvertFeature` so `@3da/mesh` and ear-clipping stay out of the initial bundle. */
export async function triggerConvertActiveSketchToMesh(
  runtime: AppRuntime,
  showToast?: ShowToast,
): Promise<NodeId | null> {
  const mod = await import('./drawConvertFeature');
  return mod.convertActiveSketchToMesh(runtime, showToast);
}
