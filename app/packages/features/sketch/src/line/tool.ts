import {
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSessionUndoStack,
  type Command,
  type NodeId,
  type ParamValue,
  type Point2D,
  type SnapExtraPoint,
  type SnapQueryOptions,
  type SnapResult,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import {
  buildGeometricLineAutoConstraints,
  buildPointSnapAutoConstraints,
  buildSegmentSnapAutoConstraints,
  type DrawnSegment,
  computeLineMetrics,
  detectSketchProfiles,
  distanceMm,
  findPartnerOpenEnds,
  midpointMm,
  roundCoordMm,
} from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import { LINE_PARAMS, type LineTypeOption } from './params';
import {
  applyTypedLineStart,
  buildLineParamValues,
  buildLinePreview,
  createInitialLineState,
  hasPendingLineWork,
  placeLinePoint,
  resolveConstrainedLineTarget,
  type LineSessionState,
} from './state';

export const LINE_TOOL_ID = 'sketch.line';

function buildLineSnapOptions(ctx: ToolContext, state: LineSessionState): SnapQueryOptions {
  const sketch = getActiveSketch(ctx);
  const lastNode = state.nodes[state.nodes.length - 1];
  const firstNode = state.nodes[0];

  const extraPoints: SnapExtraPoint[] = [];
  if (state.nodes.length >= 3 && firstNode && !state.closed) {
    extraPoints.push({
      positionMm: firstNode.positionMm,
      label: 'Snap · first node',
      closesLoop: true,
    });
  }

  let openEndIds: Set<NodeId> | undefined;
  let closingTargetIds: Set<NodeId> | undefined;
  if (sketch) {
    const partners = firstNode?.existingPointId
      ? findPartnerOpenEnds(sketch, firstNode.existingPointId)
      : [];
    if (partners.length > 0 && state.nodes.length >= 1 && !state.closed) {
      closingTargetIds = new Set(partners);
    }
    const exclude = new Set<NodeId>();
    for (const node of state.nodes) {
      if (node.existingPointId) {
        exclude.add(node.existingPointId);
      }
    }
    if (partners.length > 0) {
      openEndIds = new Set(partners);
    }
    return {
      extraPoints,
      referencePointMm: lastNode?.positionMm,
      excludeEntityIds: exclude,
      openEndIds,
      closingTargetIds,
      closingBadge: closingTargetIds ? 'Snap · open end · closes' : undefined,
    };
  }

  return {
    extraPoints,
    referencePointMm: lastNode?.positionMm,
  };
}

function pushLineAutoConstraints(
  ctx: ToolContext,
  sketchId: NodeId,
  state: LineSessionState,
  pointIds: readonly NodeId[],
  lineIds: readonly NodeId[],
  commands: Command[],
): void {
  const sketch = getActiveSketch(ctx);
  const firstNode = state.nodes[0];
  const firstPointId = pointIds[0];
  if (firstNode && firstPointId && !firstNode.existingPointId && firstNode.snap) {
    commands.push(
      ...buildPointSnapAutoConstraints({
        sketchId,
        sketch,
        pointId: firstPointId,
        snap: firstNode.snap,
        nextId: ctx.nextId,
        allowPointCoincident: true,
      }),
    );
  }
  state.segments.forEach((seg, idx) => {
    const lineId = lineIds[idx];
    const endPointId = pointIds[seg.endIndex];
    const endNode = state.nodes[seg.endIndex];
    if (!lineId || !endPointId || !endNode || endNode.existingPointId) {
      return;
    }
    if (seg.endSnap?.kind === 'point' && seg.endSnap.targetId) {
      commands.push(
        ...buildPointSnapAutoConstraints({
          sketchId,
          sketch,
          pointId: endPointId,
          snap: seg.endSnap,
          nextId: ctx.nextId,
          allowPointCoincident: true,
        }),
      );
    } else if (seg.endSnap) {
      commands.push(
        ...buildSegmentSnapAutoConstraints({
          sketchId,
          sketch,
          lineId,
          endPointId,
          snap: seg.endSnap,
          nextId: ctx.nextId,
        }),
      );
    }
  });
  // Auto H / V / perpendicular from the drawn geometry (DESIGN.md §8). Typed angles stay as typed.
  const snapAligned = state.segments.flatMap((seg, idx) => {
    const lineId = lineIds[idx];
    const axis =
      seg.endSnap?.kind === 'alignment' && seg.endSnap.alignmentFromRef
        ? seg.endSnap.alignmentAxis
        : undefined;
    return lineId && axis ? [{ id: 'snap', kind: axis, entityIds: [lineId] }] : [];
  });
  const drawn: DrawnSegment[] = [];
  state.segments.forEach((seg, idx) => {
    const lineId = lineIds[idx];
    const a = state.nodes[seg.startIndex];
    const b = state.nodes[seg.endIndex];
    if (!lineId || !a || !b || seg.lockedAngleDeg !== null) return;
    drawn.push({ lineId, startMm: a.positionMm, endMm: b.positionMm });
  });
  commands.push(
    ...buildGeometricLineAutoConstraints({
      sketchId,
      segments: drawn,
      nextId: ctx.nextId,
      existing: snapAligned,
    }),
  );
}

function buildLineApplyCommands(ctx: ToolContext, state: LineSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  if (sketchId === null || state.segments.length === 0) {
    return [];
  }
  const commands: Command[] = [];
  const construction = state.lineType === 'construction';
  const pointIds: NodeId[] = [];
  const lineIds: NodeId[] = [];

  for (const node of state.nodes) {
    if (node.existingPointId) {
      pointIds.push(node.existingPointId);
    } else {
      const pointId = ctx.nextId();
      pointIds.push(pointId);
      commands.push(
        addSketchEntityCommand(sketchId, {
          id: pointId,
          kind: 'point',
          xMm: node.positionMm.x,
          yMm: node.positionMm.y,
          construction,
        }),
      );
    }
  }

  for (const seg of state.segments) {
    const startPointId = pointIds[seg.startIndex];
    const endPointId = pointIds[seg.endIndex];
    const startNode = state.nodes[seg.startIndex];
    const endNode = state.nodes[seg.endIndex];
    if (!startPointId || !endPointId || !startNode || !endNode) {
      continue;
    }
    const lineId = ctx.nextId();
    lineIds.push(lineId);
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: lineId,
        kind: 'line',
        startPointId,
        endPointId,
        construction,
      }),
    );
    const mid = midpointMm(startNode.positionMm, endNode.positionMm);
    if (seg.lockedLengthMm !== null) {
      const len = roundCoordMm(distanceMm(startNode.positionMm, endNode.positionMm));
      commands.push(
        addSketchDimensionCommand(
          sketchId,
          buildLockedDimension(ctx.nextId(), 'length', [lineId], len, {
            x: mid.x,
            y: mid.y + 4,
          }),
        ),
      );
    }
    if (seg.lockedAngleDeg !== null) {
      const metrics = computeLineMetrics(startNode.positionMm, endNode.positionMm);
      commands.push(
        addSketchDimensionCommand(
          sketchId,
          buildLockedDimension(
            ctx.nextId(),
            'angle',
            [lineId],
            roundCoordMm(metrics.angleDeg),
            mid,
          ),
        ),
      );
    }
  }
  pushLineAutoConstraints(ctx, sketchId, state, pointIds, lineIds, commands);
  return commands;
}

function handleLineToolInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<LineSessionState>>,
  setView: (next: {
    readonly live?: Vec2Mm | null | undefined;
    readonly hover?: Vec2Mm | null | undefined;
    readonly snap?: SnapResult | null | undefined;
  }) => void,
): void {
  const state = sessionUndo.getState();
  const snapAt = (point: Point2D) => projectAndSnap(ctx, point, buildLineSnapOptions(ctx, state));

  const openEndIds = (): ReadonlySet<NodeId> => {
    const sk = getActiveSketch(ctx);
    return new Set(sk ? detectSketchProfiles(sk).openEndPointIds : []);
  };

  const commitTapOrDrop = (point: Point2D): void => {
    const hit = snapAt(point);
    if (!hit) {
      return;
    }
    setView({ snap: hit.snap });
    sessionUndo.push(state.nodes.length === 0 ? 'Start line' : 'Add line segment', () =>
      placeLinePoint(sessionUndo.getState(), hit.pointMm, hit.snap, openEndIds()),
    );
  };

  if (event.kind === 'hover') {
    const hit = snapAt(event.position);
    const chaining = state.nodes.length > 0 && !state.closed;
    setView({
      snap: hit?.snap ?? null,
      live: chaining ? (hit?.pointMm ?? null) : undefined,
      hover: chaining ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null, snap: state.nodes.length === 0 ? null : undefined });
  } else if (event.kind === 'tap') {
    setView({ hover: null, live: null });
    commitTapOrDrop(event.position);
  } else if (event.kind === 'dragStart' || event.kind === 'dragMove') {
    const hit = snapAt(event.position);
    setView({ snap: hit?.snap ?? null });
    if (state.nodes.length === 0 && event.kind === 'dragStart' && hit) {
      sessionUndo.push('Start line', () =>
        placeLinePoint(sessionUndo.getState(), hit.pointMm, hit.snap, openEndIds()),
      );
    } else {
      setView({ live: hit?.pointMm ?? null });
    }
  } else if (event.kind === 'dragEnd') {
    setView({ live: null });
    commitTapOrDrop(event.position);
  } else if (event.kind === 'dragCancel') {
    setView({ live: null, snap: null });
  }
}

function applyLineSessionParam(
  sessionUndo: ReturnType<typeof createSessionUndoStack<LineSessionState>>,
  key: string,
  value: ParamValue,
): void {
  if (key === 'length' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    sessionUndo.push('Set line length', (draft) => {
      draft.pendingLengthMm = value;
    });
  } else if (key === 'angle' && typeof value === 'number' && Number.isFinite(value)) {
    sessionUndo.push('Set line angle', (draft) => {
      draft.pendingAngleDeg = value;
    });
  } else if (
    (key === 'startX' || key === 'startY') &&
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    sessionUndo.push(`Set ${key}`, () =>
      applyTypedLineStart(sessionUndo.getState(), key === 'startX' ? 'x' : 'y', value),
    );
  } else if (key === 'type' && (value === 'sketch' || value === 'construction')) {
    const nextType: LineTypeOption = value;
    sessionUndo.push('Set line type', (draft) => {
      draft.lineType = nextType;
    });
  }
}

function createLineSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<LineSessionState>(createInitialLineState());
  let liveTargetMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handleLineToolInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) {
          liveTargetMm = next.live;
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
      applyLineSessionParam(sessionUndo, key, value);
    },
    unlockParam: (key: string) => {
      if (key === 'length' || key === 'angle') {
        sessionUndo.push(`Unlock ${key}`, (draft) => {
          if (key === 'length') {
            draft.pendingLengthMm = null;
          } else {
            draft.pendingAngleDeg = null;
          }
        });
      }
    },
    getParamValues: () => buildLineParamValues(sessionUndo.getState(), liveTargetMm),
    preview: () => {
      const state = sessionUndo.getState();
      const effectiveLive =
        !state.closed &&
        state.nodes.length >= 1 &&
        liveTargetMm === null &&
        state.pendingLengthMm !== null &&
        state.pendingAngleDeg !== null
          ? resolveConstrainedLineTarget(
              state.nodes[state.nodes.length - 1]?.positionMm ?? { x: 0, y: 0 },
              { x: 1, y: 0 },
              state.pendingLengthMm,
              state.pendingAngleDeg,
            )
          : liveTargetMm;
      return buildLinePreview(state, effectiveLive, hoverMm, lastSnap, ctx.getUnits());
    },
    apply: () => buildLineApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      liveTargetMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialLineState());
    },
    canLeave: () => (hasPendingLineWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok'),
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.line tool definition. */
export function createLineTool(): Tool {
  return {
    id: LINE_TOOL_ID,
    label: 'Line',
    modes: ['sketch'],
    rail: { group: 'right-upper', icon: 'line', order: 10 },
    params: LINE_PARAMS,
    start: (ctx) => createLineSession(ctx),
  };
}
