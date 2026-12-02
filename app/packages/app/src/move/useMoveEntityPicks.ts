import { useCallback, useState } from 'react';
import { getSketchNode, type NodeId, type ToolEvent } from '@3da/core';
import { pickSketchEntity } from '@3da/sketch';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM } from '../sketchProjection';

function toggleId(ids: readonly NodeId[], id: NodeId): NodeId[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/**
 * Entities picked inside the open sketch while Move is open: tap one, Shift+tap adds or removes,
 * tap empty space clears (the whole sketch moves when nothing is picked).
 */
export function useMoveEntityPicks(runtime: AppRuntime, isActive: () => boolean) {
  const [entityIds, setEntityIds] = useState<readonly NodeId[]>([]);
  const onTap = useCallback(
    (event: ToolEvent): boolean => {
      if (!isActive() || event.kind !== 'tap') return false;
      const doc = runtime.store.getDocument();
      const sketch =
        doc.activeSketchId === null ? null : (getSketchNode(doc, doc.activeSketchId) ?? null);
      const scale = CANVAS_PX_PER_MM * runtime.store.getCamera().zoom;
      const hit = pickSketchEntity(sketch, runtime.projectToSketch(event.position), scale).entityId;
      const additive = event.modifiers.shift;
      setEntityIds((ids) =>
        hit === null ? (additive ? ids : []) : additive ? toggleId(ids, hit) : [hit],
      );
      return true;
    },
    [isActive, runtime],
  );
  return { entityIds, setEntityIds, onTap };
}
