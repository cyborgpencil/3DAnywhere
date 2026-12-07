import {
  addSketchConstraintCommand,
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
  computeEllipseAngleDeg,
  computeEllipseFromCornerBox,
  distanceMm,
  normalizeEllipseRadii,
  roundCoordMm,
} from '@3da/sketch';
import { getActiveSketch, projectAndSnap } from '../shared/helpers';
import { ELLIPSE_TOOL_DESCRIPTOR } from './manifest';
import {
  applyTypedAngle,
  applyTypedCenter,
  applyTypedMajor,
  applyTypedMinor,
  buildEllipseParamValues,
  buildEllipsePreview,
  computeMinorPerpMm,
  createInitialEllipseState,
  hasPendingEllipseWork,
  resolveEllipseGeometry,
  type EllipseSessionState,
} from './state';

export { ELLIPSE_TOOL_ID } from './manifest';

function buildCenterSnapCommands(
  ctx: ToolContext,
  sketchId: NodeId,
  centerId: NodeId,
  ellipseId: NodeId,
  state: EllipseSessionState,
): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (state.centerSnap?.kind === 'center' && state.centerSnap.targetId) {
    const target = sketch?.entities[state.centerSnap.targetId];
    if (
      target &&
      (target.kind === 'circle' || target.kind === 'arc' || target.kind === 'ellipse')
    ) {
      return [
        addSketchConstraintCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'concentric',
          entityIds: [ellipseId, target.id],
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

function buildEllipseApplyCommands(
  ctx: ToolContext,
  sessionUndo: ReturnType<typeof createSessionUndoStack<EllipseSessionState>>,
): readonly Command[] {
  const sketch = getActiveSketch(ctx);
  if (!sketch) return [];
  const state = sessionUndo.getState();
  const resolved = resolveEllipseGeometry(state, null);
  if (!resolved || resolved.majorRadiusMm <= 1e-6 || resolved.minorRadiusMm <= 1e-6) return [];

  const isConstruction = state.kind === 'construction';
  const norm = normalizeEllipseRadii(
    resolved.majorRadiusMm,
    resolved.minorRadiusMm,
    resolved.angleDeg,
  );
  const commands: Command[] = [];
  const existing = state.centerExistingPointId
    ? sketch.entities[state.centerExistingPointId]
    : undefined;
  const centerId = existing?.kind === 'point' ? existing.id : ctx.nextId();
  if (existing?.kind !== 'point') {
    commands.push(
      addSketchEntityCommand(sketch.id, {
        id: centerId,
        kind: 'point',
        xMm: roundCoordMm(resolved.centerMm.x),
        yMm: roundCoordMm(resolved.centerMm.y),
        construction: isConstruction,
      }),
    );
  }
  const ellipseId = ctx.nextId();
  commands.push(
    addSketchEntityCommand(sketch.id, {
      id: ellipseId,
      kind: 'ellipse',
      centerPointId: centerId,
      majorRadiusMm: norm.majorRadiusMm,
      minorRadiusMm: norm.minorRadiusMm,
      angleDeg: norm.angleDeg,
      construction: isConstruction,
    }),
  );
  commands.push(...buildCenterSnapCommands(ctx, sketch.id, centerId, ellipseId, state));
  sessionUndo.reset(createInitialEllipseState(state.mode, state.kind));
  return commands;
}

function commitCenterAxesPoint(
  sessionUndo: ReturnType<typeof createSessionUndoStack<EllipseSessionState>>,
  pointMm: Vec2Mm,
  snap: SnapResult,
): void {
  const state = sessionUndo.getState();
  const existingId = snap.kind === 'point' ? snap.targetId : undefined;
  if (!state.centerMm) {
    sessionUndo.push('Place ellipse center', (draft) => {
      draft.centerMm = pointMm;
      draft.centerExistingPointId = existingId;
      draft.centerSnap = snap;
    });
    return;
  }
  if (!state.majorCommitted) {
    const dist = roundCoordMm(distanceMm(state.centerMm, pointMm));
    if (dist <= 1e-6 && !state.lockedFields.major) return;
    const nextAngle = state.lockedFields.angle
      ? (state.angleDeg ?? 0)
      : computeEllipseAngleDeg(state.centerMm, pointMm);
    const nextMajor =
      state.lockedFields.major && state.majorRadiusMm !== null ? state.majorRadiusMm : dist;
    sessionUndo.push('Set ellipse major axis', (draft) => {
      draft.majorRadiusMm = nextMajor;
      draft.angleDeg = nextAngle;
      draft.majorCommitted = true;
      if (!draft.lockedFields.minor && draft.minorRadiusMm === null) {
        draft.minorRadiusMm = roundCoordMm(Math.max(0.1, nextMajor * 0.5));
      }
    });
    return;
  }
  const centerMm = state.centerMm;
  const angleDeg = state.angleDeg ?? 0;
  const nextMinor =
    state.lockedFields.minor && state.minorRadiusMm !== null
      ? state.minorRadiusMm
      : computeMinorPerpMm(centerMm, angleDeg, pointMm);
  sessionUndo.push('Set ellipse minor axis', (draft) => {
    draft.minorRadiusMm = nextMinor;
    draft.minorCommitted = true;
  });
}

function commitCornerBoxPoint(
  sessionUndo: ReturnType<typeof createSessionUndoStack<EllipseSessionState>>,
  pointMm: Vec2Mm,
): void {
  const state = sessionUndo.getState();
  if (!state.cornerAMm) {
    sessionUndo.push('Place ellipse corner', (draft) => {
      draft.cornerAMm = pointMm;
    });
    return;
  }
  const box = computeEllipseFromCornerBox(state.cornerAMm, pointMm);
  if (!box) return;
  sessionUndo.push('Set opposite ellipse corner', (draft) => {
    draft.cornerBMm = pointMm;
    draft.centerMm = box.centerMm;
    if (!draft.lockedFields.major) draft.majorRadiusMm = box.majorRadiusMm;
    if (!draft.lockedFields.minor) draft.minorRadiusMm = box.minorRadiusMm;
    if (!draft.lockedFields.angle) draft.angleDeg = box.angleDeg;
    draft.majorCommitted = true;
    draft.minorCommitted = true;
  });
}

function handleEllipseInput(
  ctx: ToolContext,
  event: ToolEvent,
  sessionUndo: ReturnType<typeof createSessionUndoStack<EllipseSessionState>>,
  setView: (next: {
    readonly live?: Vec2Mm | null | undefined;
    readonly hover?: Vec2Mm | null | undefined;
    readonly snap?: SnapResult | null | undefined;
  }) => void,
): void {
  const commitAt = (pos: Point2D): void => {
    const hit = projectAndSnap(ctx, pos);
    if (!hit) return;
    setView({ snap: hit.snap, live: null, hover: null });
    if (sessionUndo.getState().mode === 'corner-box') {
      commitCornerBoxPoint(sessionUndo, hit.pointMm);
    } else {
      commitCenterAxesPoint(sessionUndo, hit.pointMm, hit.snap);
    }
  };

  if (event.kind === 'hover') {
    const hit = projectAndSnap(ctx, event.position);
    const st = sessionUndo.getState();
    const tracking =
      st.mode === 'corner-box'
        ? st.cornerAMm !== null && st.cornerBMm === null
        : st.centerMm !== null && !st.minorCommitted;
    setView({
      snap: hit?.snap ?? null,
      live: tracking ? (hit?.pointMm ?? null) : null,
      hover: tracking ? null : (hit?.pointMm ?? null),
    });
  } else if (event.kind === 'hoverEnd') {
    setView({ hover: null });
  } else if (event.kind === 'tap') {
    commitAt(event.position);
  } else if (event.kind === 'dragStart') {
    const hit = projectAndSnap(ctx, event.position);
    if (!hit) return;
    setView({ snap: hit.snap, live: null });
    const st = sessionUndo.getState();
    if (st.mode === 'corner-box' && !st.cornerAMm) {
      commitCornerBoxPoint(sessionUndo, hit.pointMm);
    } else if (st.mode === 'center-axes' && !st.centerMm) {
      commitCenterAxesPoint(sessionUndo, hit.pointMm, hit.snap);
    }
  } else if (event.kind === 'dragMove') {
    const hit = projectAndSnap(ctx, event.position);
    setView({ snap: hit?.snap ?? null, live: hit?.pointMm ?? null });
  } else if (event.kind === 'dragEnd') {
    commitAt(event.position);
  } else if (event.kind === 'dragCancel') {
    setView({ live: null });
  }
}

function applyEllipseParam(
  sessionUndo: ReturnType<typeof createSessionUndoStack<EllipseSessionState>>,
  key: string,
  value: ParamValue,
): void {
  if (key === 'major' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    sessionUndo.push('Set major axis', () => applyTypedMajor(sessionUndo.getState(), value));
  } else if (key === 'minor' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    sessionUndo.push('Set minor axis', () => applyTypedMinor(sessionUndo.getState(), value));
  } else if (key === 'angle' && typeof value === 'number' && Number.isFinite(value)) {
    sessionUndo.push('Set ellipse angle', () => applyTypedAngle(sessionUndo.getState(), value));
  } else if (
    (key === 'centerX' || key === 'centerY') &&
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    sessionUndo.push(`Set ${key}`, () =>
      applyTypedCenter(sessionUndo.getState(), key === 'centerX' ? 'x' : 'y', value),
    );
  } else if (key === 'mode' && (value === 'center-axes' || value === 'corner-box')) {
    if (value !== sessionUndo.getState().mode) {
      sessionUndo.push('Set ellipse mode', () =>
        createInitialEllipseState(value, sessionUndo.getState().kind),
      );
    }
  } else if (key === 'kind' && (value === 'sketch' || value === 'construction')) {
    if (value !== sessionUndo.getState().kind) {
      sessionUndo.push('Set ellipse kind', (draft) => {
        draft.kind = value;
      });
    }
  }
}

function createEllipseSession(ctx: ToolContext): ToolSession {
  const sessionUndo = createSessionUndoStack<EllipseSessionState>(createInitialEllipseState());
  let liveMm: Vec2Mm | null = null;
  let hoverMm: Vec2Mm | null = null;
  let lastSnap: SnapResult | null = null;

  return {
    onInput: (event: ToolEvent) => {
      handleEllipseInput(ctx, event, sessionUndo, (next) => {
        if (next.live !== undefined) liveMm = next.live;
        if (next.hover !== undefined) hoverMm = next.hover;
        if (next.snap !== undefined) lastSnap = next.snap;
      });
    },
    setParam: (key: string, value: ParamValue) => {
      applyEllipseParam(sessionUndo, key, value);
    },
    unlockParam: (key: string) => {
      if (key === 'major' || key === 'minor' || key === 'angle') {
        sessionUndo.push(`Unlock ${key}`, (draft) => {
          draft.lockedFields = { ...draft.lockedFields, [key]: false };
        });
      }
    },
    getParamValues: () => buildEllipseParamValues(sessionUndo.getState(), liveMm),
    preview: () =>
      buildEllipsePreview(sessionUndo.getState(), liveMm, hoverMm, lastSnap, ctx.getUnits()),
    apply: () => buildEllipseApplyCommands(ctx, sessionUndo),
    cancel: () => {
      liveMm = null;
      hoverMm = null;
      lastSnap = null;
      const st = sessionUndo.getState();
      sessionUndo.reset(createInitialEllipseState(st.mode, st.kind));
    },
    canLeave: () =>
      hasPendingEllipseWork(sessionUndo.getState()) ? 'needs-apply-or-discard' : 'ok',
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the `sketch.ellipse` tool definition (Center + axes or Corner box). */
export function createEllipseTool(): Tool {
  return {
    ...ELLIPSE_TOOL_DESCRIPTOR,
    start: (ctx) => createEllipseSession(ctx),
  };
}
