import { useEffect } from 'react';
import { syncSketchProjectionsCommand, type ProjectDocument } from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import {
  getLoadedProjectFeature,
  loadProjectFeature,
  type ProjectFeatureModule,
} from './projectLoader';

function hasLinkedProjections(doc: ProjectDocument): boolean {
  return Object.values(doc.nodes).some(
    (node) =>
      node.kind === 'sketch' &&
      Object.values(node.entities).some((e) => e.kind === 'line' && e.projectedFrom !== undefined),
  );
}

function syncAll(
  mod: ProjectFeatureModule,
  runtime: AppRuntime,
  bodies: readonly BodyMeshView[],
): void {
  const doc = runtime.store.getDocument();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch') continue;
    const frame = resolvePlaneNodeFrame(doc, node.planeId);
    const plan = mod.planProjectionSync(node, bodies, {
      originMm: frame.origin,
      normal: frame.normal,
      xAxis: frame.xAxis,
    });
    if (plan && (plan.moves.length > 0 || plan.flags.length > 0)) {
      runtime.store.dispatchBatch('Update projected geometry', [
        syncSketchProjectionsCommand(node.id, plan.moves, plan.flags),
      ]);
    }
  }
}

/**
 * After a rebuild, linked projections (Project > Link) follow their body edges: the points move,
 * the ids stay, and an edge that is gone turns its line into a fixed copy. Loads the Project chunk
 * only when the document actually has linked lines.
 */
export function useProjectionSync(
  runtime: AppRuntime,
  builtMeshes: readonly BodyMeshView[] | undefined,
): void {
  useEffect(() => {
    if (!builtMeshes || builtMeshes.length === 0) return undefined;
    if (!hasLinkedProjections(runtime.store.getDocument())) return undefined;
    let alive = true;
    const loaded = getLoadedProjectFeature();
    if (loaded) {
      syncAll(loaded, runtime, builtMeshes);
      return undefined;
    }
    void loadProjectFeature().then(
      (mod) => {
        if (alive) syncAll(mod, runtime, builtMeshes);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [builtMeshes, runtime]);
}
