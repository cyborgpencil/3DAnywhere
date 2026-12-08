import { ARC_TOOL_DESCRIPTOR } from '../manifest';
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSessionUndoStack,
  type Command,
  type NodeId,
  type ParamValue,
  type Point2D,
  type SnapResult,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import {
  buildArcTangentAutoConstraints,
  computeCenterArcFromPoints,
  computeThreePointArc,
  distanceMm,
} from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import {
  applyTypedArcRadius,
  applyTypedArcStart,
  applyTypedArcSweep,
  buildArcParamValues,
  buildArcPreview,
  createInitialArcState,
  hasPendingArcWork,
  resolveArcEndpointsForPreviewOrCommit,
  resolveOutgoingTangentAtPoint,
  type ArcSessionState,
} from './state';

export { ARC_TOOL_ID } from '../manifest';

/** Reuses an existing point id, or adds a new point and returns its id. */
function pushArcPoint(
  ctx: ToolContext,
  commands: Command[],
  sketchId: NodeId,
  at: { readonly x: number; readonly y: number },
  existingId: NodeId | null | undefined,
): NodeId {
  if (existingId) return existingId;
  const id = ctx.nextId();
  commands.push(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'point',
      xMm: at.x,
      yMm: at.y,
      construction: false,
    }),
  );
  return id;
}

function buildArcApplyCommands(ctx: ToolContext, state: ArcSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  const resolved = resolveArcEndpointsForPreviewOrCommit(state, null);
  if (sketchId === null || !resolved) {
    return [];
  }
  const { startMm, endMm, midMm } = resolved;
  const geom = computeThreePointArc(startMm, endMm, midMm);
  if (geom.isCollinear || geom.radiusMm <= 1e-6) {
    return [];
  }

  const commands: Command[] = [];
  const startId = pushArcPoint(ctx, commands, sketchId, startMm, state.startExistingPointId);
  const endId = pushArcPoint(ctx, commands, sketchId, endMm, state.endExistingPointId);
  const midId = pushArcPoint(ctx, commands, sketchId, midMm, undefined);

  const arcId = ctx.nextId();
  commands.push(
    addSketchEntityCommand(sketchId, {
      id: arcId,
      kind: 'arc',
      startPointId: startId,
      endPointId: endId,
      midPointId: midId,
      construction: false,
    }),
  );

  if (state.arcType === 'tangent' && state.tangentSourceEntityId) {
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: ctx.nextId(),
        kind: 'tangent',
        entityIds: [arcId, state.tangentSourceEntityId],
      }),
    );
  } else if (state.typedRadiusMm === null && state.typedSweepDeg === null) {
    // Auto tangent when the arc leaves a line end along the line (DESIGN.md §8).
    commands.push(
      ...buildArcTangentAutoConstraints({
        sketchId,
        arcId,
        sketch: getActiveSketch(ctx),
        startPointId: state.startExistingPointId ?? null,
        endPointId: state.endExistingPointId ?? null,
        centerMm: geom.centerMm,
        nextId: ctx.nextId,
      }),
    );
  }
  if (state.typedRadiusMm !== null) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'radius', [arcId], state.typedRadiusMm, midMm),
      ),
    );
  }
  if (state.typedSweepDeg !== null) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'angle', [arcId], state.typedSweepDeg, midMm),
      ),
    );
  }
  return commands;
}

function commitArcPoint(
  ctx: ToolContext,
  point: Point2D,
  sessionUndo: ReturnType<typeof createSessionUndoStack<ArcSessionState>>,
  setView: (next: { readonly snap?: SnapResult | null | undefined }) => void,
): void {
  const state = sessionUndo.getState();
  const hit = projectAndSnap(ctx, point);
  if (!hit) return;
  setView({ snap: hit.snap });
  const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
  if (state.arcType === 'center') {
    if (!state.centerMm) {
      sessionUndo.push('Set arc center', (draft) => {
        draft.centerMm = hit.pointMm;
      });
    } else if (!state.startMm) {
      if (distanceMm(state.centerMm, hit.pointMm) <= 1e-6) return;
      sessionUndo.push('Set arc start', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
      });
    } else {
      const derived = computeCenterArcFromPoints(
        state.centerMm,
        state.startMm,
        hit.pointMm,
        state.centerCcw,
      );
      if (!derived) return;
      sessionUndo.push('Set arc end', (draft) => {
        draft.endMm = derived.endMm;
        draft.midMm = derived.midMm;
        draft.endExistingPointId = undefined;
        draft.typedRadiusMm = null;
        draft.typedSweepDeg = null;
      });
    }
    return;
  }
  if (state.arcType === 'tangent') {
    if (!state.startMm) {
      const tangent = resolveOutgoingTangentAtPoint(getActiveSketch(ctx), existingId);
      sessionUndo.push('Set tangent arc start', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
        draft.tangentDirMm = tangent?.dir ?? { x: 1, y: 0 };
        draft.tangentSourceEntityId = tangent?.entityId;
      });
    } else if (distanceMm(state.startMm, hit.pointMm) > 1e-6) {
      sessionUndo.push('Set tangent arc end', (draft) => {
        draft.endMm = hit.pointMm;
        draft.endExistingPointId = existingId;
      });
    }
    return;
  }
  if (!state.startMm) {
    sessionUndo.push('Set arc start', (draft) => {
      draft.startMm = hit.pointMm;
      draft.startExistingPointId = existingId;
    });
  } else if (!state.endMm) {
    if (distanceMm(state.startMm, hit.pointMm) <= 1e-6) return;
    sessionUndo.push('Set arc end', (draft) => {
      draft.endMm = hit.pointMm;
      draft.endExistingPointId = existingId;
    });
  } else {
    sessionUndo.push('Bend arc middle node', (draft) => {
      draft.midMm = hit.pointMm;
      draft.typedRadiusMm = null;
      draft.typedSweepDeg = null;
    });
  }
}

function handleArcToolInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<ArcSessionState>>,
  setView: (next: {
    readonly live?: Vec2Mm | null | undefined;
    readonly hover?: Vec2Mm | null | undefined;
    readonly snap?: SnapResult | null | undefined;
  }) => void,
): void {
  const state = sessionUndo.getState();

  if (event.kind === 'hover') {
    const hit = projectAndSnap(ctx, event.position);
    const tracking =
      state.arcType === 'center'
        ? state.centerMm !== null && (!state.startMm || !state.endMm)
        : state.arcType === 'tangent'
          ? state.startMm !== null && state.endMm === null
          : state.startMm !== null && (!state.endMm || !state.midMm);
    setView({
      snap: hit?.snap ?? null,
      live: tracking ? (hit?.pointMm ?? null) : undefined,
      hover: tracking ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null });
  } else if (event.kind === 'tap') {
    setView({ hover: null, live: null });
    commitArcPoint(ctx, event.position, sessionUndo, setView);
  } else if (event.kind === 'dragStart') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null });
    if (state.arcType === '3-point' && !state.startMm && hit) {
      const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
      sessionUndo.push('Set arc start', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
      });
    } else if (state.arcType === 'tangent' && !state.startMm && hit) {
      const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
      const tangent = resolveOutgoingTangentAtPoint(getActiveSketch(ctx), existingId);
      sessionUndo.push('Set tangent arc start', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
        draft.tangentDirMm = tangent?.dir ?? { x: 1, y: 0 };
        draft.tangentSourceEntityId = tangent?.entityId;
      });
    } else if (state.arcType === 'center' && !state.centerMm && hit) {
      sessionUndo.push('Set arc center', (draft) => {
        draft.centerMm = hit.pointMm;
      });
    } else if (state.endMm && hit) {
      setView({ live: hit.pointMm });
    }
  } else if (event.kind === 'dragMove') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null, live: hit?.pointMm ?? null });
  } else if (event.kind === 'dragEnd') {
    setView({ live: null });
    commitArcPoint(ctx, event.position, sessionUndo, setView);
  } else if (event.kind === 'dragCancel') {
    setView({ live: null });
  }
}

function createArcSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<ArcSessionState>(createInitialArcState());
  let livePointMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handleArcToolInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) {
          livePointMm = next.live;
        }
        if (next.hover !== undefined) {
          hoverMm = next.hover;
        }
        if (next.snap !== undefined) {
          lastSnap = next.snap;
        }
      });
    },
    setParam: (key: string, value: ParamValue) => {
      if (key === 'radius' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        sessionUndo.push('Set arc radius', () =>
          applyTypedArcRadius(sessionUndo.getState(), value),
        );
      } else if (
        key === 'sweep' &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value > 0
      ) {
        sessionUndo.push('Set arc sweep', () => applyTypedArcSweep(sessionUndo.getState(), value));
      } else if ((key === 'startX' || key === 'startY') && typeof value === 'number') {
        sessionUndo.push(`Set ${key}`, () =>
          applyTypedArcStart(sessionUndo.getState(), key === 'startX' ? 'x' : 'y', value),
        );
      } else if (
        key === 'type' &&
        (value === '3-point' || value === 'center' || value === 'tangent')
      ) {
        const cur = sessionUndo.getState();
        if (cur.arcType !== value) {
          sessionUndo.push(`Set arc type (${value})`, () => createInitialArcState(value));
        }
      }
    },
    unlockParam: (key: string) => {
      if (key === 'radius' || key === 'sweep') {
        sessionUndo.push(`Unlock arc ${key}`, (draft) => {
          if (key === 'radius') {
            draft.typedRadiusMm = null;
          } else {
            draft.typedSweepDeg = null;
          }
        });
      }
    },
    getParamValues: () => buildArcParamValues(sessionUndo.getState(), livePointMm),
    preview: () =>
      buildArcPreview(sessionUndo.getState(), livePointMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildArcApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      livePointMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialArcState());
    },
    canLeave: () => (hasPendingArcWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.arc tool definition (3-point). */
export function createArcTool(): Tool {
  return {
    ...ARC_TOOL_DESCRIPTOR,
    start: (ctx) => createArcSession(ctx),
  };
}
