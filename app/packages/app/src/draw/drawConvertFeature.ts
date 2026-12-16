import { getSketchNode, is3DSketch, type NodeId, type SketchNode } from '@3da/core';
import { faceCountOf } from '@3da/mesh';
import { buildPolygonMeshFromSketch } from '../../../features/draw-mode/src/index';
import type { ShowToast } from '../files/projectFileActions';
import { createAndCommitMeshBody } from '../meshMode/meshSessionHelpers';
import type { AppRuntime } from '../runtime';
import { resolvePlaneNodeFrame } from '../sketchProjection';

function resolveTargetSketch(runtime: AppRuntime): SketchNode | null {
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId) {
    const active = getSketchNode(doc, doc.activeSketchId);
    if (active) return active;
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'sketch') return node;
  }
  return null;
}

/**
 * Converts the active (or first) planar 2D sketch into a watertight `@3da/mesh` `BodyNode`
 * in one undoable step without modifying or consuming the source sketch.
 */
export function convertActiveSketchToMesh(
  runtime: AppRuntime,
  showToast?: ShowToast,
): NodeId | null {
  const sketch = resolveTargetSketch(runtime);
  if (!sketch) {
    showToast?.('Open a sketch before converting to Mesh.', 'warn');
    return null;
  }
  if (is3DSketch(sketch)) {
    showToast?.('To Mesh supports planar 2D sketches.', 'warn');
    return null;
  }
  const frame = resolvePlaneNodeFrame(runtime.store.getDocument(), sketch.planeId);
  const mesh = buildPolygonMeshFromSketch(sketch, frame);
  const faceCount = mesh ? faceCountOf(mesh) : 0;
  if (!mesh || faceCount === 0) {
    showToast?.('Draw a closed profile or path first.', 'warn');
    return null;
  }
  const bodyId = createAndCommitMeshBody(runtime, `${sketch.name} Mesh`, mesh, 'converted');
  showToast?.(`Converted "${sketch.name}" to Mesh (${String(faceCount)} faces)`, 'success');
  return bodyId;
}
