import { CIRCLE_TOOL_DESCRIPTOR } from '../manifest';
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
import {
  applyTypedCircleCenter,
  applyTypedCircleDiameter,
  buildCircleParamValues,
  buildCirclePreview,
  createInitialCircleState,
  hasPendingCircleWork,
  resolveCircleGeometry,
  resolveCircleRimMm,
  type CircleSessionState,
} from './state';

export { CIRCLE_TOOL_ID } from '../manifest';

function buildCircleApplyCommands(ctx: ToolContext, state: CircleSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  const resolved = resolveCircleGeometry(state, null);
  if (sketchId === null || !resolved || resolved.diameterMm <= 1e-6) {
    return [];
  }
  const { centerMm, diameterMm } = resolved;

  const commands: Command[] = [];
  const centerId =
    state.circleType === 'center-diameter' && state.centerExistingPointId
      ? state.centerExistingPointId
      : ctx.nextId();
  if (state.circleType !== 'center-diameter' || !state.centerExistingPointId) {
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: centerId,
        kind: 'point',
        xMm: centerMm.x,
        yMm: centerMm.y,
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
          x: centerMm.x,
          y: centerMm.y - diameterMm / 2 - 6,
        }),
      ),
    );
  }
  const sketch = getActiveSketch(ctx);
  if (state.circleType === 'center-diameter') {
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
  }
  return commands;
}

function commitCirclePoint(
  ctx: ToolContext,
  point: Point2D,
  sessionUndo: ReturnType<typeof createSessionUndoStack<CircleSessionState>>,
  setView: (next: { readonly snap?: SnapResult | null | undefined }) => void,
): void {
  const state = sessionUndo.getState();
  const hit = projectAndSnap(ctx, point);
  if (!hit) return;
  setView({ snap: hit.snap });
  if (state.circleType !== 'center-diameter') {
    const limit = state.circleType === '2-point' ? 2 : 3;
    sessionUndo.push(
      `Place circle point ${String(Math.min(state.rimPointsMm.length + 1, limit))}`,
      (draft) => {
        if (draft.rimPointsMm.length < limit) {
          draft.rimPointsMm = [...draft.rimPointsMm, hit.pointMm];
        } else {
          const next = [...draft.rimPointsMm];
          next[limit - 1] = hit.pointMm;
          draft.rimPointsMm = next;
        }
      },
    );
    return;
  }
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

  if (event.kind === 'hover') {
    const hit = projectAndSnap(ctx, event.position);
    const tracking =
      state.circleType === 'center-diameter'
        ? state.centerMm !== null && state.rimMm === null
        : state.rimPointsMm.length > 0 &&
          state.rimPointsMm.length < (state.circleType === '2-point' ? 2 : 3);
    setView({
      snap: hit?.snap ?? null,
      live: tracking ? (hit?.pointMm ?? null) : undefined,
      hover: tracking ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null });
  } else if (event.kind === 'tap') {
    setView({ hover: null, live: null });
    commitCirclePoint(ctx, event.position, sessionUndo, setView);
  } else if (event.kind === 'dragStart') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null });
    if (state.circleType === 'center-diameter' && !state.centerMm && hit) {
      const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
      sessionUndo.push('Place circle center', (draft) => {
        draft.centerMm = hit.pointMm;
        draft.centerExistingPointId = existingId;
        draft.centerSnap = hit.snap;
      });
    } else if (state.circleType !== 'center-diameter' && state.rimPointsMm.length === 0 && hit) {
      sessionUndo.push('Place circle point 1', (draft) => {
        draft.rimPointsMm = [hit.pointMm];
      });
    }
  } else if (event.kind === 'dragMove') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null, live: hit?.pointMm ?? null });
  } else if (event.kind === 'dragEnd') {
    setView({ live: null });
    commitCirclePoint(ctx, event.position, sessionUndo, setView);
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
      } else if (
        key === 'type' &&
        (value === 'center-diameter' || value === '2-point' || value === '3-point')
      ) {
        const cur = sessionUndo.getState();
        if (cur.circleType !== value) {
          sessionUndo.push(`Set circle type (${value})`, () => createInitialCircleState(value));
        }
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
    ...CIRCLE_TOOL_DESCRIPTOR,
    start: (ctx) => createCircleSession(ctx),
  };
}
