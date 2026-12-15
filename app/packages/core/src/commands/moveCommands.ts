import type { NodeId } from '../document/ids';
import type { PlaneSource, ProjectDocument, Vec3, Vec3Mm } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function requireNode<K extends 'plane' | 'sketch'>(
  draft: Draft<ProjectDocument>,
  nodeId: NodeId,
  kind: K,
): Extract<Draft<ProjectDocument>['nodes'][string], { kind: K }> {
  const node = draft.nodes[nodeId];
  if (node?.kind !== kind) {
    throw new Error(`Node "${nodeId}" is not a ${kind}.`);
  }
  return node as Extract<Draft<ProjectDocument>['nodes'][string], { kind: K }>;
}

/** Translates a plane's origin by a world vector (sketches on the plane follow). */
export function translatePlaneCommand(planeId: NodeId, deltaMm: Vec3Mm): Command {
  return createCommand('plane.translate', 'Move plane', (draft) => {
    const plane = requireNode(draft, planeId, 'plane');
    plane.originMm = {
      x: plane.originMm.x + deltaMm.x,
      y: plane.originMm.y + deltaMm.y,
      z: plane.originMm.z + deltaMm.z,
    };
  });
}

/** Points a sketch at another plane node (used when a sketch gets its own moved plane). */
export function setSketchPlaneCommand(sketchId: NodeId, planeId: NodeId): Command {
  return createCommand('sketch.setPlane', 'Set sketch plane', (draft) => {
    requireNode(draft, planeId, 'plane');
    const sketch = requireNode(draft, sketchId, 'sketch');
    if (sketch.planeId === planeId) return;
    sketch.planeId = planeId;
  });
}

/** Updates a plane's origin, normal, xAxis, and optional source atomically (whole-sketch unlock/rotate). */
export function transformPlaneCommand(
  planeId: NodeId,
  next: {
    readonly originMm: Vec3Mm;
    readonly normal: Vec3;
    readonly xAxis: Vec3;
    readonly source?: PlaneSource | undefined;
  },
): Command {
  return createCommand('plane.transform', 'Transform plane', (draft) => {
    const plane = requireNode(draft, planeId, 'plane');
    plane.originMm = { ...next.originMm };
    plane.normal = { ...next.normal };
    plane.xAxis = { ...next.xAxis };
    if (next.source !== undefined) {
      plane.source = castDraft(next.source);
    }
  });
}
