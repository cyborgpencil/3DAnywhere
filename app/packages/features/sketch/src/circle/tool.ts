import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSessionUndoStack,
  type Command,
  type ParamValue,
  type Point2D,
  type SnapResult,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import { buildPointSnapAutoConstraints } from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import { CIRCLE_PARAMS } from './params';
import {
  applyTypedCircleCenter,
  applyTypedCircleDiameter,
  buildCircleParamValues,
  buildCirclePreview,
  createInitialCircleState,
  hasPendingCircleWork,
  resolveCircleDiameterMm,
  resolveCircleRimMm,
  type CircleSessionState,
} from './state';

export const CIRCLE_TOOL_ID = 'sketch.circle';

function buildCircleApplyCommands(ctx: ToolContext, state: CircleSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  const diameterMm = resolveCircleDiameterMm(state, null);
  if (sketchId === null || !state.centerMm || diameterMm === null || diameterMm <= 1e-6) {
    return [];
  }

  const commands: Command[] = [];
  const centerId = state.centerExistingPointId ?? ctx.nextId();
  if (!state.centerExistingPointId) {
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: centerId,
        kind: 'point',
        xMm: state.centerMm.x,
        yMm: state.centerMm.y,
        construction: false,
      }),
    );
  }

  const circleId = ctx.nextId();
  commands.push(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm,
      construction: false,
    }),
  );

  if (state.typedDiameterMm !== null) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'diameter', [circleId], diameterMm, {
          x: state.centerMm.x,
          y: state.centerMm.y - diameterMm / 2 - 6,
        }),
      ),
    );
  }
  const sketch = getActiveSketch(ctx);
  if (state.centerSnap?.kind === 'center' && state.centerSnap.targetId) {
    const target = sketch?.entities[state.centerSnap.targetId];
    if (target && (target.kind === 'circle' || target.kind === 'arc')) {
      commands.push(
        addSketchConstraintCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'concentric',
          entityIds: [circleId, target.id],
        }),
      );
    }
  } else if (!state.centerExistingPointId && state.centerSnap) {
    commands.push(
      ...buildPointSnapAutoConstraints({
        sketchId,
        sketch,
        pointId: centerId,
        snap: state.centerSnap,
        nextId: ctx.nextId,
      }),
    );
  }
  return commands;
}

function handleCircleToolInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<CircleSessionState>>,
  setView: (next: {
    readonly live?: Vec2Mm | null | undefined;
    readonly hover?: Vec2Mm | null | undefined;
    readonly snap?: SnapResult | null | undefined;
  }) => void,
): void {
  const state = sessionUndo.getState();
  const commitPoint = (point: Point2D): void => {
    const hit = projectAndSnap(ctx, point);
    if (!hit) {
      return;
    }
    setView({ snap: hit.snap });
    const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
    if (!state.centerMm) {
      sessionUndo.push('Place circle center', (draft) => {
        draft.centerMm = hit.pointMm;
        draft.centerExistingPointId = existingId;
        draft.centerSnap = hit.snap;
      });
    } else {
      const nextRim =
        state.typedDiameterMm !== null
          ? resolveCircleRimMm(state.centerMm, state.typedDiameterMm, hit.pointMm)
          : hit.pointMm;
      sessionUndo.push('Set circle rim', (draft) => {
        draft.rimMm = nextRim;
      });
    }
  };

  if (event.kind === 'hover') {
    const hit = projectAndSnap(ctx, event.position);
    const trackingRim = state.centerMm !== null && state.rimMm === null;
    setView({
      snap: hit?.snap ?? null,
      live: trackingRim ? (hit?.pointMm ?? null) : undefined,
      hover: trackingRim ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null });
  } else if (event.kind === 'tap') {
    setView({ hover: null, live: null });
    commitPoint(event.position);
  } else if (event.kind === 'dragStart') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null });
    if (!state.centerMm && hit) {
      const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
      sessionUndo.push('Place circle center', (draft) => {
        draft.centerMm = hit.pointMm;
        draft.centerExistingPointId = existingId;
        draft.centerSnap = hit.snap;
      });
    }
  } else if (event.kind === 'dragMove') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null, live: hit?.pointMm ?? null });
  } else if (event.kind === 'dragEnd') {
    setView({ live: null });
    commitPoint(event.position);
  } else if (event.kind === 'dragCancel') {
    setView({ live: null });
  }
}

function createCircleSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<CircleSessionState>(createInitialCircleState());
  let liveRimMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handleCircleToolInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) {
          liveRimMm = next.live;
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
      if (key === 'diameter' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        sessionUndo.push('Set circle diameter', () =>
          applyTypedCircleDiameter(sessionUndo.getState(), value),
        );
      } else if ((key === 'centerX' || key === 'centerY') && typeof value === 'number') {
        sessionUndo.push(`Set ${key}`, () =>
          applyTypedCircleCenter(sessionUndo.getState(), key === 'centerX' ? 'x' : 'y', value),
        );
      }
    },
    unlockParam: (key: string) => {
      if (key === 'diameter') {
        sessionUndo.push('Unlock diameter', (draft) => {
          draft.typedDiameterMm = null;
        });
      }
    },
    getParamValues: () => buildCircleParamValues(sessionUndo.getState(), liveRimMm),
    preview: () =>
      buildCirclePreview(sessionUndo.getState(), liveRimMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildCircleApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      liveRimMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialCircleState());
    },
    canLeave: () =>
      hasPendingCircleWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok',
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.circle tool definition (Center + diameter). */
export function createCircleTool(): Tool {
  return {
    id: CIRCLE_TOOL_ID,
    label: 'Circle',
    modes: ['sketch'],
    rail: { group: 'right-upper', icon: 'circle', order: 30 },
    params: CIRCLE_PARAMS,
    start: (ctx) => createCircleSession(ctx),
  };
}
