import {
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
import { buildPointSnapAutoConstraints, roundCoordMm } from '@3da/sketch';
import { getActiveSketch, projectAndSnap } from '../shared/helpers';
import { SPLINE_TOOL_DESCRIPTOR } from './manifest';
import {
  buildSplineParamValues,
  buildSplinePreview,
  createInitialSplineState,
  findDraftPointIndexAt,
  hasPendingSplineWork,
  resolveSelectedSplineIndex,
  type SplineDraftPoint,
  type SplineSessionState,
} from './state';

export { SPLINE_TOOL_ID } from './manifest';

function buildSplineApplyCommands(ctx: ToolContext, state: SplineSessionState): readonly Command[] {
  const sketchId = ctx.getDocument().activeSketchId;
  if (sketchId === null || state.points.length < 2) {
    return [];
  }
  const sketch = getActiveSketch(ctx);
  const isConstruction = state.kind === 'construction';
  const commands: Command[] = [];
  const pointIds: NodeId[] = [];

  for (const pt of state.points) {
    const pointId = pt.existingPointId ?? ctx.nextId();
    pointIds.push(pointId);
    if (!pt.existingPointId) {
      commands.push(
        addSketchEntityCommand(sketchId, {
          id: pointId,
          kind: 'point',
          xMm: pt.positionMm.x,
          yMm: pt.positionMm.y,
          construction: isConstruction,
        }),
      );
      if (pt.snap) {
        commands.push(
          ...buildPointSnapAutoConstraints({
            sketchId,
            sketch,
            pointId,
            snap: pt.snap,
            nextId: ctx.nextId,
          }),
        );
      }
    }
  }

  const firstId = pointIds[0];
  const controlPointIds =
    state.closed && pointIds.length >= 3 && firstId ? [...pointIds, firstId] : pointIds;
  commands.push(
    addSketchEntityCommand(sketchId, {
      id: ctx.nextId(),
      kind: 'spline',
      controlPointIds,
      curveMode: state.curveMode,
      construction: isConstruction,
    }),
  );
  return commands;
}

function handleSplineTap(
  hit: { readonly pointMm: Vec2Mm; readonly snap: SnapResult },
  sessionUndo: ReturnType<typeof createSessionUndoStack<SplineSessionState>>,
): void {
  const state = sessionUndo.getState();
  const existingDraftIdx = findDraftPointIndexAt(state.points, hit.pointMm);
  if (existingDraftIdx !== null) {
    if (existingDraftIdx === 0 && state.points.length >= 3 && !state.closed) {
      sessionUndo.push('Close spline', (draft) => {
        draft.closed = true;
        draft.selectedIndex = 0;
      });
      return;
    }
    if (state.selectedIndex !== existingDraftIdx) {
      sessionUndo.push(`Select spline point ${String(existingDraftIdx + 1)}`, (draft) => {
        draft.selectedIndex = existingDraftIdx;
      });
    }
    return;
  }

  const existingPointId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
  const nextPoint: SplineDraftPoint = {
    positionMm: { x: roundCoordMm(hit.pointMm.x), y: roundCoordMm(hit.pointMm.y) },
    existingPointId,
    snap: hit.snap,
  };
  sessionUndo.push(`Add spline point ${String(state.points.length + 1)}`, (draft) => {
    draft.points.push(nextPoint);
    draft.selectedIndex = draft.points.length - 1;
  });
}

function handleSplineDragEvent(
  event: Extract<ToolEvent, { kind: 'dragStart' | 'dragMove' | 'dragEnd' }>,
  hit: { readonly pointMm: Vec2Mm; readonly snap: SnapResult } | null,
  sessionUndo: ReturnType<typeof createSessionUndoStack<SplineSessionState>>,
  dragState: { index: number | null; posMm: Vec2Mm | null },
  setSnap: (snap: SnapResult | null) => void,
): void {
  const state = sessionUndo.getState();
  if (event.kind === 'dragStart') {
    if (!hit) return;
    setSnap(hit.snap);
    const idx = findDraftPointIndexAt(state.points, hit.pointMm);
    if (idx !== null) {
      dragState.index = idx;
      dragState.posMm = hit.pointMm;
    }
    return;
  }
  if (event.kind === 'dragMove') {
    if (!hit) return;
    setSnap(hit.snap);
    if (dragState.index !== null) {
      dragState.posMm = hit.pointMm;
    }
    return;
  }
  const activeDragIdx = dragState.index;
  dragState.index = null;
  dragState.posMm = null;
  if (!hit) return;
  setSnap(hit.snap);
  if (activeDragIdx === null) {
    handleSplineTap(hit, sessionUndo);
    return;
  }
  const snappedPos = { x: roundCoordMm(hit.pointMm.x), y: roundCoordMm(hit.pointMm.y) };
  const existingPointId = hit.snap.kind === 'point' ? hit.snap.targetId : undefined;
  sessionUndo.push(`Move spline point ${String(activeDragIdx + 1)}`, (draft) => {
    draft.points[activeDragIdx] = { positionMm: snappedPos, existingPointId, snap: hit.snap };
    draft.selectedIndex = activeDragIdx;
  });
}

function handleSplineInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<SplineSessionState>>,
  view: {
    hoverMm: Vec2Mm | null;
    lastSnap: SnapResult | null;
    dragIndex: number | null;
    dragPosMm: Vec2Mm | null;
    pendingAutoApply: boolean;
  },
): void {
  const project = (pos: Point2D) => projectAndSnap(ctx, pos);
  if (event.kind === 'hover') {
    const hit = project(event.position);
    view.hoverMm = hit?.pointMm ?? null;
    view.lastSnap = hit?.snap ?? null;
  } else if (event.kind === 'hoverEnd') {
    view.hoverMm = null;
    view.lastSnap = null;
  } else if (event.kind === 'tap') {
    view.hoverMm = null;
    const hit = project(event.position);
    if (!hit) return;
    view.lastSnap = null;
    handleSplineTap(hit, sessionUndo);
  } else if (event.kind === 'doubleTap') {
    if (sessionUndo.getState().points.length >= 2) {
      view.pendingAutoApply = true;
    }
  } else if (event.kind === 'dragCancel') {
    view.dragIndex = null;
    view.dragPosMm = null;
  } else if (event.kind === 'dragStart' || event.kind === 'dragMove' || event.kind === 'dragEnd') {
    const hit = project(event.position);
    const dragBox = { index: view.dragIndex, posMm: view.dragPosMm };
    handleSplineDragEvent(event, hit, sessionUndo, dragBox, (snap) => {
      view.lastSnap = snap;
    });
    view.dragIndex = dragBox.index;
    view.dragPosMm = dragBox.posMm;
  }
}

function applySplineParam(
  sessionUndo: ReturnType<typeof createSessionUndoStack<SplineSessionState>>,
  key: string,
  value: ParamValue,
): void {
  const state = sessionUndo.getState();
  if (
    (key === 'pointX' || key === 'pointY') &&
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    const activeIdx = resolveSelectedSplineIndex(state);
    if (activeIdx === null) return;
    const current = state.points[activeIdx];
    if (!current) return;
    const rounded = roundCoordMm(value);
    const nextPos =
      key === 'pointX'
        ? { x: rounded, y: current.positionMm.y }
        : { x: current.positionMm.x, y: rounded };
    sessionUndo.push(`Set spline ${key}`, (draft) => {
      draft.points[activeIdx] = { positionMm: nextPos };
    });
  } else if (key === 'curveMode' && (value === 'through' || value === 'control')) {
    if (value !== state.curveMode) {
      sessionUndo.push('Set spline curve mode', (draft) => {
        draft.curveMode = value;
      });
    }
  } else if (key === 'closed' && (value === 'on' || value === 'off')) {
    const nextClosed = value === 'on';
    if (nextClosed !== state.closed) {
      sessionUndo.push('Toggle closed spline', (draft) => {
        draft.closed = nextClosed;
      });
    }
  } else if (key === 'curvature' && (value === 'show' || value === 'hide')) {
    const nextCurvature = value === 'show';
    if (nextCurvature !== state.showCurvature) {
      sessionUndo.push('Toggle spline curvature', (draft) => {
        draft.showCurvature = nextCurvature;
      });
    }
  } else if (key === 'kind' && (value === 'sketch' || value === 'construction')) {
    if (value !== state.kind) {
      sessionUndo.push('Set spline kind', (draft) => {
        draft.kind = value;
      });
    }
  }
}

function createSplineSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<SplineSessionState>(createInitialSplineState());
  const view = {
    hoverMm: null as Vec2Mm | null,
    lastSnap: null as SnapResult | null,
    dragIndex: null as number | null,
    dragPosMm: null as Vec2Mm | null,
    pendingAutoApply: false,
  };

  return {
    onInput: (event: ToolEvent) => {
      handleSplineInput(ctx, event, sessionUndo, view);
    },
    setParam: (key: string, value: ParamValue) => {
      applySplineParam(sessionUndo, key, value);
    },
    getParamValues: () => buildSplineParamValues(sessionUndo.getState()),
    preview: () =>
      buildSplinePreview(
        sessionUndo.getState(),
        view.hoverMm,
        view.dragIndex,
        view.dragPosMm,
        view.lastSnap,
        ctx.getUnits(),
      ),
    apply: () => buildSplineApplyCommands(ctx, sessionUndo.getState()),
    cancel: () => {
      view.hoverMm = null;
      view.lastSnap = null;
      view.dragIndex = null;
      view.dragPosMm = null;
      view.pendingAutoApply = false;
      sessionUndo.reset(createInitialSplineState());
    },
    canLeave: () =>
      hasPendingSplineWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok',
    consumeAutoApply: () => {
      const due = view.pendingAutoApply;
      view.pendingAutoApply = false;
      return due;
    },
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the sketch.spline tool definition (Through points / Control points B-spline). */
export function createSplineTool(): Tool {
  return {
    ...SPLINE_TOOL_DESCRIPTOR,
    start: (ctx) => createSplineSession(ctx),
  };
}
