import {
  isDrawNodeEffectivelyLocked,
  isFeatureEnabled,
  type NodeId,
  type Sketch3DConstraintKind,
  type SketchNode,
  type Vec3Mm,
} from '@3da/core';
import type { Sketch3DToolDraft } from '../../../features/sketch-3d/src/index';
import { notifyLockedSketchEdit } from '../draw/drawLayersState';
import type { AppRuntime } from '../runtime';
import type { Sketch3DFeatureModule } from './sketch3dLoader';

export function initialDraft3D(): Sketch3DToolDraft {
  return {
    workPlane: 'XY',
    axisLock: 'free',
    depthMm: 0,
    anchorMm: { x: 0, y: 0, z: 0 },
    chainPointIds: [],
    pendingPoints: [],
    hoverMm: null,
    hoveredSnapPointId: null,
  };
}

function advanceChain(prev: Sketch3DToolDraft, pointId: NodeId, pos: Vec3Mm): Sketch3DToolDraft {
  return {
    ...prev,
    anchorMm: pos,
    depthMm: 0,
    chainPointIds: [...prev.chainPointIds, pointId],
    pendingPoints: [{ id: pointId, pos }],
  };
}

/** Commits a 3D point placement for the active 3D draw tool and returns updated draft state. */
export function placePoint3DInSketch(args: {
  readonly runtime: AppRuntime;
  readonly mod: Sketch3DFeatureModule;
  readonly sketch: SketchNode;
  readonly activeToolId: string | null;
  readonly draft: Sketch3DToolDraft;
  readonly pos: Vec3Mm;
  readonly snapPointId: NodeId | null;
}): Sketch3DToolDraft {
  const { runtime, mod, sketch, activeToolId, draft, pos, snapPointId } = args;
  const doc = runtime.store.getDocument();
  if (isFeatureEnabled('drawMode') && isDrawNodeEffectivelyLocked(doc, sketch.id)) {
    notifyLockedSketchEdit();
    return draft;
  }
  if (activeToolId === 'sketch.arc') {
    const nextPending = [...draft.pendingPoints, { id: snapPointId ?? undefined, pos }];
    if (nextPending.length < 3) {
      return { ...draft, anchorMm: pos, pendingPoints: nextPending };
    }
    const res = mod.buildAddArc3DCommands({ sketch, pts: nextPending, nextId: runtime.nextId });
    runtime.store.dispatchBatch('Add 3D arc', [...res.commands]);
    return { ...draft, anchorMm: pos, depthMm: 0, pendingPoints: [], chainPointIds: [] };
  }
  if (activeToolId === 'sketch.spline') {
    const nextPending = [...draft.pendingPoints, { id: snapPointId ?? undefined, pos }];
    return { ...draft, anchorMm: pos, pendingPoints: nextPending };
  }
  if (activeToolId === 'sketch.line' || activeToolId === null || activeToolId === 'sketch.node') {
    const prevId = draft.chainPointIds[draft.chainPointIds.length - 1];
    if (activeToolId === 'sketch.line' && prevId && sketch.entities[prevId]?.kind === 'point') {
      const res = mod.buildAddLine3DCommands({
        sketch,
        startPointId: prevId,
        endMm: pos,
        snapEndPointId: snapPointId,
        nextId: runtime.nextId,
      });
      runtime.store.dispatchBatch('Add 3D line', [...res.commands]);
      return advanceChain(draft, res.endPointId, pos);
    }
    const res = mod.buildAddPoint3DCommands({
      sketch,
      pointMm: pos,
      snapPointId,
      nextId: runtime.nextId,
    });
    if (res.commands.length > 0) {
      runtime.store.dispatchBatch('Add 3D point', [...res.commands]);
    }
    if (activeToolId === 'sketch.line') {
      return advanceChain(draft, res.pointId, pos);
    }
    return { ...draft, anchorMm: pos, depthMm: 0, chainPointIds: [], pendingPoints: [] };
  }
  return draft;
}

/** Finalizes an in-progress spline (>= 2 pts) or clears an active line/arc chain. */
export function finishChain3DInSketch(args: {
  readonly runtime: AppRuntime;
  readonly mod: Sketch3DFeatureModule;
  readonly sketch: SketchNode;
  readonly activeToolId: string | null;
  readonly draft: Sketch3DToolDraft;
}): Sketch3DToolDraft {
  const { runtime, mod, sketch, activeToolId, draft } = args;
  if (activeToolId === 'sketch.spline' && draft.pendingPoints.length >= 2) {
    const res = mod.buildAddSpline3DCommands({
      sketch,
      pts: draft.pendingPoints,
      nextId: runtime.nextId,
    });
    runtime.store.dispatchBatch('Add 3D spline', [...res.commands]);
  }
  return { ...draft, chainPointIds: [], pendingPoints: [] };
}

/** Picks target entities/points and applies a 3D constraint with synchronous LM solving. */
export function applyConstraint3DInSketch(args: {
  readonly runtime: AppRuntime;
  readonly mod: Sketch3DFeatureModule;
  readonly sketch: SketchNode;
  readonly kind: Sketch3DConstraintKind | 'fix' | 'perpendicular';
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): boolean {
  const { runtime, mod, sketch, kind, showToast } = args;
  const doc = runtime.store.getDocument();
  if (isFeatureEnabled('drawMode') && isDrawNodeEffectivelyLocked(doc, sketch.id)) {
    showToast('Layer is locked — unlock to edit', 'warn');
    return false;
  }
  const points = Object.values(sketch.entities).filter((e) => e.kind === 'point');
  const lines = Object.values(sketch.entities).filter((e) => e.kind === 'line');
  let pointIds: NodeId[];
  let entityIds: NodeId[] = [];
  if (kind === 'fix') {
    const pt = points[points.length - 1];
    if (!pt) return false;
    pointIds = [pt.id];
  } else if (kind === 'on-plane') {
    if (points.length === 0) return false;
    pointIds = [points[points.length - 1]?.id ?? ''].filter(Boolean);
  } else if (kind === 'perpendicular') {
    if (lines.length < 2) {
      showToast('Draw at least 2 lines for perpendicular constraint', 'warn');
      return false;
    }
    const l1 = lines[lines.length - 2];
    const l2 = lines[lines.length - 1];
    if (!l1 || !l2) return false;
    entityIds = [l1.id, l2.id];
    pointIds = [l1.startPointId, l1.endPointId, l2.startPointId, l2.endPointId];
  } else {
    const line = lines[lines.length - 1];
    if (line) {
      entityIds = [line.id];
      pointIds = [line.startPointId, line.endPointId];
    } else if (points.length >= 2) {
      const a = points[points.length - 2];
      const b = points[points.length - 1];
      if (!a || !b) return false;
      pointIds = [a.id, b.id];
    } else {
      showToast('Draw a line or 2 points first', 'warn');
      return false;
    }
  }
  const applied = mod.build3DConstraintApplyCommands({
    sketch,
    kind,
    pointIds,
    entityIds,
    constraintId: runtime.nextId(),
  });
  runtime.store.dispatchBatch(`Apply 3D ${kind}`, [...applied.commands]);
  showToast(`Applied ${kind} (DOF ${String(applied.dof)})`);
  return true;
}
