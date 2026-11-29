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
import { distanceMm, roundCoordMm } from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';

export type CircleSessionState = {
  readonly centerMm: Vec2Mm | null;
  readonly centerExistingPointId?: NodeId | undefined;
  readonly centerSnap?: SnapResult | undefined;
  readonly rimMm: Vec2Mm | null;
  readonly typedDiameterMm: number | null;
};

export function createInitialCircleState(): CircleSessionState {
  return {
    centerMm: null,
    rimMm: null,
    typedDiameterMm: null,
  };
}

export function resolveCircleDiameterMm(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
): number | null {
  if (state.typedDiameterMm !== null) {
    return state.typedDiameterMm;
  }
  const activeRim = liveRimMm ?? state.rimMm;
  if (!state.centerMm || !activeRim) {
    return null;
  }
  return roundCoordMm(distanceMm(state.centerMm, activeRim) * 2);
}

export function resolveCircleRimMm(
  centerMm: Vec2Mm,
  diameterMm: number,
  referenceRimMm: Vec2Mm | null,
): Vec2Mm {
  const radius = Math.abs(diameterMm) / 2;
  if (!referenceRimMm || distanceMm(centerMm, referenceRimMm) <= 1e-6) {
    return { x: roundCoordMm(centerMm.x + radius), y: centerMm.y };
  }
  const angle = Math.atan2(referenceRimMm.y - centerMm.y, referenceRimMm.x - centerMm.x);
  return {
    x: roundCoordMm(centerMm.x + radius * Math.cos(angle)),
    y: roundCoordMm(centerMm.y + radius * Math.sin(angle)),
  };
}

export function applyTypedCircleDiameter(
  state: CircleSessionState,
  diameterMm: number,
): CircleSessionState {
  const centerMm = state.centerMm ?? { x: 0, y: 0 };
  const absDia = Math.abs(diameterMm);
  return {
    ...state,
    centerMm,
    rimMm: resolveCircleRimMm(centerMm, absDia, state.rimMm),
    typedDiameterMm: absDia,
  };
}

export function applyTypedCircleCenter(
  state: CircleSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): CircleSessionState {
  const prev = state.centerMm ?? { x: 0, y: 0 };
  const nextCenter = axis === 'x' ? { x: valueMm, y: prev.y } : { x: prev.x, y: valueMm };
  const nextRim =
    state.typedDiameterMm !== null
      ? resolveCircleRimMm(nextCenter, state.typedDiameterMm, state.rimMm)
      : state.rimMm;
  return {
    ...state,
    centerMm: nextCenter,
    centerExistingPointId: undefined,
    rimMm: nextRim,
  };
}

export function buildCircleParamValues(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  return {
    diameter: {
      value: resolveCircleDiameterMm(state, liveRimMm),
      locked: state.typedDiameterMm !== null,
    },
    centerX: { value: state.centerMm ? state.centerMm.x : null, locked: false },
    centerY: { value: state.centerMm ? state.centerMm.y : null, locked: false },
    type: { value: 'center-diameter', locked: false },
  };
}

export function buildCirclePreview(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (!state.centerMm) {
    if (!hoverMm) {
      return null;
    }
    return {
      points: [{ id: 'circle-hover', positionMm: hoverMm, style: 'hover' }],
      segments: [],
      snap: lastSnap ?? undefined,
    };
  }

  const diameterMm = resolveCircleDiameterMm(state, liveRimMm);
  const points: PreviewPoint[] = [
    { id: 'circle-center', positionMm: state.centerMm, style: 'active' },
  ];
  if (diameterMm === null || diameterMm <= 1e-6) {
    return { points, segments: [], snap: lastSnap ?? undefined };
  }

  const isCommittedRim = state.rimMm !== null && liveRimMm === null;
  const rimPos = resolveCircleRimMm(state.centerMm, diameterMm, liveRimMm ?? state.rimMm);
  points.push({
    id: 'circle-rim',
    positionMm: rimPos,
    style: isCommittedRim ? 'active' : 'snap',
  });
  const segments: PreviewSegment[] = [{ startMm: state.centerMm, endMm: rimPos, dashed: true }];
  const dimensions: PreviewDimension[] = [
    {
      label: 'Ø',
      value: formatDimValue(diameterMm, units),
      unit: units.displayUnit,
      locked: state.typedDiameterMm !== null,
      positionMm: rimPos,
    },
  ];
  return {
    points,
    segments,
    circles: [{ centerMm: state.centerMm, diameterMm, dashed: !isCommittedRim }],
    dimensions,
    snap: lastSnap ?? undefined,
  };
}

export function hasPendingCircleWork(state: CircleSessionState): boolean {
  return state.centerMm !== null;
}
