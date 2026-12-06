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
  buildPointSnapAutoConstraints,
  clampPolygonSides,
  computePolygonVertexRadiusMm,
  computeRegularPolygonVertices,
  roundCoordMm,
} from '@3da/sketch';
import { buildLockedDimension, getActiveSketch, projectAndSnap } from '../shared/helpers';
import { POLYGON_TOOL_DESCRIPTOR } from './manifest';
import {
  applyTypedPolygonCenter,
  applyTypedPolygonRadius,
  buildPolygonParamValues,
  buildPolygonPreview,
  createInitialPolygonState,
  hasPendingPolygonWork,
  resolvePolygonAngleRad,
  resolvePolygonRadiusMm,
  resolvePolygonRimMm,
  type PolygonSessionState,
} from './state';

export { POLYGON_TOOL_ID } from './manifest';

function buildCenterSnapCommands(
  ctx: ToolContext,
  sketchId: NodeId,
  centerId: NodeId,
  circleId: NodeId,
  state: PolygonSessionState,
): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (state.centerSnap?.kind === 'center' && state.centerSnap.targetId) {
    const target = sketch?.entities[state.centerSnap.targetId];
    if (target && (target.kind === 'circle' || target.kind === 'arc')) {
      return [
        addSketchConstraintCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'concentric',
          entityIds: [circleId, target.id],
        }),
      ];
    }
  } else if (!state.centerExistingPointId && state.centerSnap) {
    return buildPointSnapAutoConstraints({
      sketchId,
      sketch,
      pointId: centerId,
      snap: state.centerSnap,
      nextId: ctx.nextId,
    });
  }
  return [];
}

function pushPolygonEdgesAndConstraints(
  ctx: ToolContext,
  sketchId: NodeId,
  circleId: NodeId,
  vertices: readonly Vec2Mm[],
  isConstruction: boolean,
  commands: Command[],
): readonly NodeId[] {
  const vertexIds: NodeId[] = vertices.map((v) => {
    const id = ctx.nextId();
    commands.push(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'point',
        xMm: v.x,
        yMm: v.y,
        construction: isConstruction,
      }),
    );
    return id;
  });

  const lineIds: NodeId[] = [];
  for (let i = 0; i < vertexIds.length; i += 1) {
    const startPointId = vertexIds[i];
    const endPointId = vertexIds[(i + 1) % vertexIds.length];
    if (!startPointId || !endPointId) continue;
    const lineId = ctx.nextId();
    lineIds.push(lineId);
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: lineId,
        kind: 'line',
        startPointId,
        endPointId,
        construction: isConstruction,
      }),
    );
  }

  for (const vid of vertexIds) {
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: ctx.nextId(),
        kind: 'coincident',
        entityIds: [vid, circleId],
      }),
    );
  }
  const firstLineId = lineIds[0];
  if (firstLineId) {
    for (let i = 1; i < lineIds.length; i += 1) {
      const lid = lineIds[i];
      if (!lid) continue;
      commands.push(
        addSketchConstraintCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'equal',
          entityIds: [firstLineId, lid],
        }),
      );
    }
  }
  return lineIds;
}

function buildPolygonRadiusDimCommand(
  ctx: ToolContext,
  sketchId: NodeId,
  centerId: NodeId,
  circleId: NodeId,
  firstLineId: NodeId | undefined,
  centerMm: Vec2Mm,
  firstVertex: Vec2Mm | undefined,
  radiusMm: number,
  fit: PolygonSessionState['fit'],
): readonly Command[] {
  const labelOffset = firstVertex
    ? {
        x: roundCoordMm((firstVertex.x - centerMm.x) * 0.5),
        y: roundCoordMm((firstVertex.y - centerMm.y) * 0.5 - 4),
      }
    : { x: 0, y: -6 };
  if (fit === 'inscribed') {
    return [
      addSketchDimensionCommand(
        sketchId,
        buildLockedDimension(ctx.nextId(), 'radius', [circleId], radiusMm, labelOffset),
      ),
    ];
  }
  if (!firstLineId) return [];
  return [
    addSketchDimensionCommand(
      sketchId,
      buildLockedDimension(
        ctx.nextId(),
        'distance',
        [centerId, firstLineId],
        radiusMm,
        labelOffset,
      ),
    ),
  ];
}

function buildPolygonApplyCommands(
  ctx: ToolContext,
  state: PolygonSessionState,
): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  const radiusMm = resolvePolygonRadiusMm(state, null);
  if (sketchId === null || !state.centerMm || radiusMm === null || radiusMm <= 1e-6) {
    return [];
  }

  const sides = clampPolygonSides(state.sides);
  const angleRad = resolvePolygonAngleRad(state, null);
  const isConstruction = state.kind === 'construction';
  const vertexRadius = computePolygonVertexRadiusMm(radiusMm, sides, state.fit);
  const vertices = computeRegularPolygonVertices(
    state.centerMm,
    radiusMm,
    sides,
    angleRad,
    state.fit,
  );

  const commands: Command[] = [];
  const centerId = state.centerExistingPointId ?? ctx.nextId();
  if (!state.centerExistingPointId) {
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: centerId,
        kind: 'point',
        xMm: state.centerMm.x,
        yMm: state.centerMm.y,
        construction: isConstruction,
      }),
    );
  }

  const circleId = ctx.nextId();
  commands.push(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm: roundCoordMm(vertexRadius * 2),
      construction: true,
    }),
  );

  const lineIds = pushPolygonEdgesAndConstraints(
    ctx,
    sketchId,
    circleId,
    vertices,
    isConstruction,
    commands,
  );
  if (state.typedRadiusMm !== null) {
    commands.push(
      ...buildPolygonRadiusDimCommand(
        ctx,
        sketchId,
        centerId,
        circleId,
        lineIds[0],
        state.centerMm,
        vertices[0],
        radiusMm,
        state.fit,
      ),
    );
  }

  commands.push(...buildCenterSnapCommands(ctx, sketchId, centerId, circleId, state));
  return commands;
}

function handlePolygonInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<PolygonSessionState>>,
  setView: (next: {
    readonly live?: Vec2Mm | null | undefined;
    readonly hover?: Vec2Mm | null | undefined;
    readonly snap?: SnapResult | null | undefined;
  }) => void,
): void {
  const state = sessionUndo.getState();
  const commitPoint = (point: Point2D): void => {
    const hit = projectAndSnap(ctx, point);
    if (!hit) return;
    setView({ snap: hit.snap });
    const existingId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
    if (!state.centerMm) {
      sessionUndo.push('Place polygon center', (draft) => {
        draft.centerMm = hit.pointMm;
        draft.centerExistingPointId = existingId;
        draft.centerSnap = hit.snap;
      });
    } else {
      const nextRim =
        state.typedRadiusMm !== null
          ? resolvePolygonRimMm(state.centerMm, state.typedRadiusMm, hit.pointMm)
          : hit.pointMm;
      sessionUndo.push('Set polygon radius', (draft) => {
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
      sessionUndo.push('Place polygon center', (draft) => {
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

function applyPolygonParam(
  sessionUndo: ReturnType<typeof createSessionUndoStack<PolygonSessionState>>,
  key: string,
  value: ParamValue,
): void {
  if (key === 'radius' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    sessionUndo.push('Set polygon radius', () =>
      applyTypedPolygonRadius(sessionUndo.getState(), value),
    );
  } else if (key === 'sides' && typeof value === 'number' && Number.isFinite(value)) {
    const clamped = clampPolygonSides(value);
    if (clamped !== sessionUndo.getState().sides) {
      sessionUndo.push('Set polygon sides', (draft) => {
        draft.sides = clamped;
      });
    }
  } else if ((key === 'centerX' || key === 'centerY') && typeof value === 'number') {
    sessionUndo.push(`Set ${key}`, () =>
      applyTypedPolygonCenter(sessionUndo.getState(), key === 'centerX' ? 'x' : 'y', value),
    );
  } else if (key === 'fit' && (value === 'inscribed' || value === 'circumscribed')) {
    if (value !== sessionUndo.getState().fit) {
      sessionUndo.push('Set polygon fit', (draft) => {
        draft.fit = value;
      });
    }
  } else if (key === 'kind' && (value === 'sketch' || value === 'construction')) {
    if (value !== sessionUndo.getState().kind) {
      sessionUndo.push('Set polygon type', (draft) => {
        draft.kind = value;
      });
    }
  }
}

function createPolygonSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<PolygonSessionState>(createInitialPolygonState());
  let liveRimMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handlePolygonInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) liveRimMm = next.live;
        if (next.hover !== undefined) hoverMm = next.hover;
        if (next.snap !== undefined) lastSnap = next.snap;
      });
    },
    setParam: (key: string, value: ParamValue) => {
      applyPolygonParam(sessionUndo, key, value);
    },
    unlockParam: (key: string) => {
      if (key === 'radius') {
        sessionUndo.push('Unlock radius', (draft) => {
          draft.typedRadiusMm = null;
        });
      }
    },
    getParamValues: () => buildPolygonParamValues(sessionUndo.getState(), liveRimMm),
    preview: () =>
      buildPolygonPreview(sessionUndo.getState(), liveRimMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildPolygonApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      liveRimMm = null;
      hoverMm = null;
      lastSnap = null;
      sessionUndo.reset(createInitialPolygonState());
    },
    canLeave: () =>
      hasPendingPolygonWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok',
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.polygon tool definition (Regular polygon, 3 to 64 sides). */
export function createPolygonTool(): Tool {
  return {
    ...POLYGON_TOOL_DESCRIPTOR,
    start: (ctx) => createPolygonSession(ctx),
  };
}
