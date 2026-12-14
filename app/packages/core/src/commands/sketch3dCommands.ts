import type { NodeId } from '../document/ids';
import type { SketchNode, Vec3Mm } from '../document/types';
import { createCommand } from './createCommand';
import type { Command } from './types';

/** Updates a batch of 3D point positions in a sketch in one undoable command. */
export function updateSketchPoints3DCommand(
  sketchId: NodeId,
  positions: Readonly<Record<NodeId, Vec3Mm>>,
): Command {
  return createCommand('sketch.updatePoints3d', 'Update 3D sketch points', (draft) => {
    const node = draft.nodes[sketchId];
    if (node?.kind !== 'sketch') {
      throw new Error(`Sketch "${sketchId}" does not exist.`);
    }
    const sketch = node as SketchNode & {
      entities: Record<NodeId, SketchNode['entities'][string]>;
    };
    for (const [pointId, pos] of Object.entries(positions)) {
      const entity = sketch.entities[pointId];
      if (entity?.kind !== 'point') continue;
      (entity as { xMm: number; yMm: number; zMm?: number }).xMm = pos.x;
      (entity as { xMm: number; yMm: number; zMm?: number }).yMm = pos.y;
      (entity as { xMm: number; yMm: number; zMm?: number }).zMm = pos.z;
    }
  });
}
