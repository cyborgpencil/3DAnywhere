import type {
  NodeId,
  ParamFieldState,
  PreviewDimension,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  SnapResult,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  applyRectangleTypedSize,
  computeRectangleCorners,
  midpointMm,
  roundCoordMm,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';

export type RectSessionState = {
  readonly startMm: Vec2Mm | null;
  readonly startExistingPointId?: NodeId | undefined;
  readonly startSnap?: SnapResult | undefined;
  readonly endMm: Vec2Mm | null;
  readonly endExistingPointId?: NodeId | undefined;
  readonly typedWidthMm: number | null;
  readonly typedHeightMm: number | null;
};

export function createInitialRectState(): RectSessionState {
  return {
    startMm: null,
    endMm: null,
    typedWidthMm: null,
    typedHeightMm: null,
  };
}

export function resolveRectOppositeCorner(
  state: RectSessionState,
  candidateEndMm: Vec2Mm | null,
): Vec2Mm | null {
  if (!state.startMm) {
    return null;
  }
  const baseEnd = candidateEndMm ?? state.endMm;
  if (!baseEnd && state.typedWidthMm === null && state.typedHeightMm === null) {
    return null;
  }
  if (state.typedWidthMm === null && state.typedHeightMm === null) {
    return baseEnd;
  }
  return applyRectangleTypedSize(state.startMm, baseEnd, state.typedWidthMm, state.typedHeightMm);
}

export function applyTypedRectSize(
  state: RectSessionState,
  axis: 'width' | 'height',
  valueMm: number,
): RectSessionState {
  const startMm = state.startMm ?? { x: 0, y: 0 };
  const nextTypedW = axis === 'width' ? Math.abs(valueMm) : state.typedWidthMm;
  const nextTypedH = axis === 'height' ? Math.abs(valueMm) : state.typedHeightMm;
  const nextEnd = applyRectangleTypedSize(startMm, state.endMm, nextTypedW, nextTypedH);
  return {
    ...state,
    startMm,
    endMm: nextEnd,
    endExistingPointId: undefined,
    typedWidthMm: nextTypedW,
    typedHeightMm: nextTypedH,
  };
}

export function applyTypedRectStart(
  state: RectSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): RectSessionState {
  const prev = state.startMm ?? { x: 0, y: 0 };
  const nextStart = axis === 'x' ? { x: valueMm, y: prev.y } : { x: prev.x, y: valueMm };
  const nextEnd =
    state.typedWidthMm !== null || state.typedHeightMm !== null
      ? applyRectangleTypedSize(nextStart, state.endMm, state.typedWidthMm, state.typedHeightMm)
      : state.endMm;
  return {
    ...state,
    startMm: nextStart,
    startExistingPointId: undefined,
    endMm: nextEnd,
  };
}

export function buildRectParamValues(
  state: RectSessionState,
  liveEndMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  const opp = resolveRectOppositeCorner(state, liveEndMm);
  const w =
    state.startMm && opp ? roundCoordMm(Math.abs(opp.x - state.startMm.x)) : state.typedWidthMm;
  const h =
    state.startMm && opp ? roundCoordMm(Math.abs(opp.y - state.startMm.y)) : state.typedHeightMm;
  return {
    width: { value: w, locked: state.typedWidthMm !== null },
    height: { value: h, locked: state.typedHeightMm !== null },
    startX: { value: state.startMm ? state.startMm.x : null, locked: false },
    startY: { value: state.startMm ? state.startMm.y : null, locked: false },
    type: { value: '2-point-corner', locked: false },
  };
}

export function buildRectPreview(
  state: RectSessionState,
  liveEndMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (!state.startMm) {
    if (!hoverMm) {
      return null;
    }
    return {
      points: [{ id: 'rect-hover', positionMm: hoverMm, style: 'hover' }],
      segments: [],
      snap: lastSnap ?? undefined,
    };
  }
  const opp = resolveRectOppositeCorner(state, liveEndMm);
  if (!opp) {
    return {
      points: [{ id: 'rect-start', positionMm: state.startMm, style: 'active' }],
      segments: [],
      snap: lastSnap ?? undefined,
    };
  }
  const { corners, widthMm, heightMm } = computeRectangleCorners(state.startMm, opp);
  const isCommittedEnd = state.endMm !== null && liveEndMm === null;
  const points: PreviewPoint[] = isCommittedEnd
    ? corners.map((c, idx) => ({
        id: `rect-corner-${String(idx)}`,
        positionMm: c,
        style: 'active',
      }))
    : [
        { id: 'rect-corner-0', positionMm: corners[0], style: 'active' },
        { id: 'rect-corner-2', positionMm: corners[2], style: 'snap' },
      ];
  const segments: PreviewSegment[] = [
    { startMm: corners[0], endMm: corners[1], dashed: !isCommittedEnd },
    { startMm: corners[1], endMm: corners[2], dashed: !isCommittedEnd },
    { startMm: corners[2], endMm: corners[3], dashed: !isCommittedEnd },
    { startMm: corners[3], endMm: corners[0], dashed: !isCommittedEnd },
  ];
  const dimensions: PreviewDimension[] = [
    {
      label: 'W',
      value: formatDimValue(widthMm, units),
      unit: units.displayUnit,
      locked: state.typedWidthMm !== null,
      positionMm: midpointMm(corners[0], corners[1]),
    },
    {
      label: 'H',
      value: formatDimValue(heightMm, units),
      unit: units.displayUnit,
      locked: state.typedHeightMm !== null,
      positionMm: midpointMm(corners[1], corners[2]),
    },
  ];
  return {
    points,
    segments,
    dimensions,
    snap: lastSnap ?? undefined,
    closedPolygonMm: widthMm > 1e-6 && heightMm > 1e-6 ? corners : undefined,
  };
}

export function hasPendingRectWork(state: RectSessionState): boolean {
  return state.startMm !== null;
}
