import { RECT_TOOL_DESCRIPTOR } from '../manifest';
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
import { buildPointSnapAutoConstraints, midpointMm, roundCoordMm } from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import {
  applyTypedRectSize,
  applyTypedRectStart,
  buildRectParamValues,
  buildRectPreview,
  computeRectGeometry,
  createInitialRectState,
  hasPendingRectWork,
  resolveRectOppositeCorner,
  type RectSessionState,
} from './state';

export { RECT_TOOL_ID } from '../manifest';

function pushRectPointCommands(
  sketchId: string,
  corners: readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm],
  cornerIds: readonly [string, string, string, string],
  state: RectSessionState,
  commands: Command[],
): void {
  const reusedEndId =
    state.rectType === '2-point-corner' && cornerIds[2] === state.endExistingPointId;
  for (let i = 0; i < 4; i += 1) {
    if (
      (state.rectType === '2-point-corner' && i === 0 && state.startExistingPointId) ||
      (i === 2 && reusedEndId)
    ) {
      continue;
    }
    const c = corners[i];
    const cid = cornerIds[i];
    if (c && cid) {
      commands.push(
        addSketchEntityCommand(sketchId, {
          id: cid,
          kind: 'point',
          xMm: c.x,
          yMm: c.y,
          construction: false,
        }),
      );
    }
  }
}

function pushRectDimensionsAndConstraints(
  ctx: ToolContext,
  sketchId: string,
  state: RectSessionState,
  corners: readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm],
  widthMm: number,
  heightMm: number,
  p0Id: string,
  edgeIds: readonly [string, string, string, string],
  commands: Command[],
): void {
  const [l0Id, l1Id, l2Id, l3Id] = edgeIds;
  if (state.typedWidthMm !== null) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(
          ctx.nextId(),
          'length',
          [l0Id],
          roundCoordMm(widthMm),
          midpointMm(corners[0], corners[1]),
        ),
      ),
    );
  }
  if (state.typedHeightMm !== null) {
    commands.push(
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(
          ctx.nextId(),
          'length',
          [l1Id],
          roundCoordMm(heightMm),
          midpointMm(corners[1], corners[2]),
        ),
      ),
    );
  }
  commands.push(
    addSketchConstraintCommand(sketchId, {
      id: ctx.nextId(),
      kind: 'horizontal',
      entityIds: [l0Id],
    }),
    addSketchConstraintCommand(sketchId, { id: ctx.nextId(), kind: 'vertical', entityIds: [l1Id] }),
    addSketchConstraintCommand(sketchId, {
      id: ctx.nextId(),
      kind: 'horizontal',
      entityIds: [l2Id],
    }),
    addSketchConstraintCommand(sketchId, { id: ctx.nextId(), kind: 'vertical', entityIds: [l3Id] }),
  );
  if (state.rectType === '2-point-corner' && !state.startExistingPointId) {
    commands.push(
      ...buildPointSnapAutoConstraints({
        sketchId,
        sketch: getActiveSketch(ctx),
        pointId: p0Id,
        snap: state.startSnap,
        nextId: ctx.nextId,
      }),
    );
  }
}

function pushCenterRectAnchor(
  ctx: ToolContext,
  sketchId: string,
  state: RectSessionState,
  p0Id: string,
  p2Id: string,
  commands: Command[],
): void {
  if (!state.startMm) return;
  const centerId = state.startExistingPointId ?? ctx.nextId();
  if (!state.startExistingPointId) {
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: centerId,
        kind: 'point',
        xMm: state.startMm.x,
        yMm: state.startMm.y,
        construction: true,
      }),
      ...buildPointSnapAutoConstraints({
        sketchId,
        sketch: getActiveSketch(ctx),
        pointId: centerId,
        snap: state.startSnap,
        nextId: ctx.nextId,
      }),
    );
  }
  commands.push(
    addSketchConstraintCommand(sketchId, {
      id: ctx.nextId(),
      kind: 'symmetric',
      entityIds: [p0Id, p2Id, centerId],
    }),
  );
}

function buildRectApplyCommands(ctx: ToolContext, state: RectSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  const opp = resolveRectOppositeCorner(state, null);
  if (sketchId === null || !state.startMm || !opp) {
    return [];
  }
  const { corners, widthMm, heightMm } = computeRectGeometry(state.rectType, state.startMm, opp);
  if (widthMm <= 1e-6 || heightMm <= 1e-6) {
    return [];
  }

  const commands: Command[] = [];
  const isCenter = state.rectType === 'center';
  const p0Id = !isCenter && state.startExistingPointId ? state.startExistingPointId : ctx.nextId();
  const p1Id = ctx.nextId();
  const p2Id =
    !isCenter &&
    state.typedWidthMm === null &&
    state.typedHeightMm === null &&
    state.endExistingPointId
      ? state.endExistingPointId
      : ctx.nextId();
  const p3Id = ctx.nextId();
  pushRectPointCommands(sketchId, corners, [p0Id, p1Id, p2Id, p3Id], state, commands);

  if (isCenter) {
    pushCenterRectAnchor(ctx, sketchId, state, p0Id, p2Id, commands);
  }

  const l0Id = ctx.nextId();
  const l1Id = ctx.nextId();
  const l2Id = ctx.nextId();
  const l3Id = ctx.nextId();
  const edgeSpecs = [
    [l0Id, p0Id, p1Id],
    [l1Id, p1Id, p2Id],
    [l2Id, p2Id, p3Id],
    [l3Id, p3Id, p0Id],
  ] as const;
  for (const [eid, startId, endId] of edgeSpecs) {
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: eid,
        kind: 'line',
        startPointId: startId,
        endPointId: endId,
        construction: false,
      }),
    );
  }
  pushRectDimensionsAndConstraints(
    ctx,
    sketchId,
    state,
    corners,
    widthMm,
    heightMm,
    p0Id,
    [l0Id, l1Id, l2Id, l3Id],
    commands,
  );
  return commands;
}

function handleRectToolInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<RectSessionState>>,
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
    if (!state.startMm) {
      sessionUndo.push('Set rectangle start', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
        draft.startSnap = hit.snap;
      });
    } else {
      sessionUndo.push('Set rectangle opposite corner', () => ({
        ...state,
        endMm: applyEndWithLocks(state, hit.pointMm),
        endExistingPointId:
          state.typedWidthMm === null && state.typedHeightMm === null ? existingId : undefined,
      }));
    }
  };

  if (event.kind === 'hover') {
    const hit = projectAndSnap(ctx, event.position);
    const trackingEnd = state.startMm !== null && state.endMm === null;
    setView({
      snap: hit?.snap ?? null,
      live: trackingEnd ? (hit?.pointMm ?? null) : undefined,
      hover: trackingEnd ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null });
  } else if (event.kind === 'tap') {
    setView({ hover: null, live: null });
    commitPoint(event.position);
  } else if (event.kind === 'dragStart') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null });
    if (!state.startMm && hit) {
      const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
      sessionUndo.push('Start rectangle', (draft) => {
        draft.startMm = hit.pointMm;
        draft.startExistingPointId = existingId;
        draft.startSnap = hit.snap;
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

function createRectSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<RectSessionState>(createInitialRectState());
  let liveEndMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handleRectToolInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) {
          liveEndMm = next.live;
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
      if ((key === 'width' || key === 'height') && typeof value === 'number' && value > 0) {
        sessionUndo.push(`Set rectangle ${key}`, () =>
          applyTypedRectSize(sessionUndo.getState(), key, value),
        );
      } else if ((key === 'startX' || key === 'startY') && typeof value === 'number') {
        sessionUndo.push(`Set rectangle ${key}`, () =>
          applyTypedRectStart(sessionUndo.getState(), key === 'startX' ? 'x' : 'y', value),
        );
      } else if (key === 'type' && (value === '2-point-corner' || value === 'center')) {
        const cur = sessionUndo.getState();
        if (cur.rectType !== value) {
          sessionUndo.push(`Set rectangle type (${value})`, () => ({
            ...createInitialRectState(),
            rectType: value,
          }));
        }
      }
    },
    unlockParam: (key: string) => {
      if (key === 'width' || key === 'height') {
        sessionUndo.push(`Unlock rectangle ${key}`, (draft) => {
          if (key === 'width') {
            draft.typedWidthMm = null;
          } else {
            draft.typedHeightMm = null;
          }
        });
      }
    },
    getParamValues: () => buildRectParamValues(sessionUndo.getState(), liveEndMm),
    preview: () =>
      buildRectPreview(sessionUndo.getState(), liveEndMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildRectApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      liveEndMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialRectState());
    },
    canLeave: () => (hasPendingRectWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

function applyEndWithLocks(state: RectSessionState, targetMm: Vec2Mm): Vec2Mm {
  return resolveRectOppositeCorner(state, targetMm) ?? targetMm;
}

/** Creates the sketch.rect tool definition (2-point corner). */
export function createRectTool(): Tool {
  return {
    ...RECT_TOOL_DESCRIPTOR,
    start: (ctx) => createRectSession(ctx),
  };
}
