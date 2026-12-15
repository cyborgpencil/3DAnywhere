import type { NodeId, ProjectDocument } from '@3da/core';
import { detectOpenChainPolylinesMm, detectSketchProfiles } from '@3da/sketch';
import { collectComponentAnd2DSketchIds } from '../draw/drawSketchQuery';
import type { AppRuntime } from '../runtime';

export function sketchHasClosedProfile(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) {
    return false;
  }
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') {
    return false;
  }
  return detectSketchProfiles(sketch).profiles.length > 0;
}

/** True when any sketch in the active component has at least one closed profile. */
export function componentHasClosedSketch(doc: ProjectDocument): boolean {
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    const node = doc.nodes[id];
    if (node?.kind === 'sketch' && detectSketchProfiles(node).profiles.length > 0) {
      return true;
    }
  }
  return false;
}

/** True when Extrude can use the sketch: a closed profile or an open chain (DESIGN.md §8). */
export function sketchCanExtrude(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) return false;
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') return false;
  return (
    detectSketchProfiles(sketch).profiles.length > 0 ||
    detectOpenChainPolylinesMm(sketch).length > 0
  );
}

/** True when the sketch is open: no closed profile but at least one open chain. */
export function sketchIsOpen(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  return sketchCanExtrude(runtime, sketchId) && !sketchHasClosedProfile(runtime, sketchId);
}
