import type { SketchNode, UnitSettings } from '@3da/core';
import {
  collectBlockedEntityIds,
  describeBlockedMove,
  type IdleNodeSnapshot,
} from '../../features/close-gap/src/index';
import type { OverlayProjector } from './overlayProjector';

/** Resolves orange blocked-move highlights, hint text, and dashed drag indicator anchors. */
export function resolveBlockedVisuals(
  activeSketch: SketchNode | null,
  idleNode: IdleNodeSnapshot,
  activeToolId: string | null,
  units: UnitSettings,
  projector: OverlayProjector,
) {
  const drag = idleNode.dragState;
  const pending =
    activeSketch &&
    activeToolId === null &&
    idleNode.pendingBlockedFix?.sketchId === activeSketch.id
      ? idleNode.pendingBlockedFix
      : null;
  const active = drag?.blocked
    ? {
        pointId: drag.pointId,
        reachedMm: drag.currentMm,
        targetMm: drag.targetMm,
        blockerIds: drag.blockerIds,
      }
    : pending;
  const blockedIds = new Set(active?.blockerIds ?? []);
  const blockedEntityIds = collectBlockedEntityIds(activeSketch, active?.blockerIds ?? []);
  const blockedHint =
    active && active.blockerIds.length > 0
      ? describeBlockedMove(activeSketch, active.blockerIds, units).hintText
      : null;
  const blockedDrag =
    active &&
    projector.isInFrontOfCamera(active.reachedMm) &&
    projector.isInFrontOfCamera(active.targetMm)
      ? {
          nodePosPx: projector.toScreen(active.reachedMm),
          targetPosPx: projector.toScreen(active.targetMm),
        }
      : null;
  return {
    blockedIds,
    blockedEntityIds,
    blockedPointId: active?.pointId ?? null,
    blockedHint,
    blockedDrag,
  };
}
