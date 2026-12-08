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
import { computeThreePointCircle, distanceMm, midpointMm, roundCoordMm } from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { CircleTypeOption } from './params';

export type CircleSessionState = {
  readonly circleType: CircleTypeOption;
  readonly centerMm: Vec2Mm | null;
  readonly centerExistingPointId?: NodeId | undefined;
  readonly centerSnap?: SnapResult | undefined;
  readonly rimMm: Vec2Mm | null;
  readonly rimPointsMm: readonly Vec2Mm[];
  readonly typedDiameterMm: number | null;
};

export function createInitialCircleState(
  circleType: CircleTypeOption = 'center-diameter',
): CircleSessionState {
  return {
    circleType,
    centerMm: null,
    rimMm: null,
    rimPointsMm: [],
    typedDiameterMm: null,
  };
}

export type ResolvedCircle = {
  readonly centerMm: Vec2Mm;
  readonly diameterMm: number;
};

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

function resolveTwoPointCircle(
  pts: readonly Vec2Mm[],
  liveMm: Vec2Mm | null,
  typedDiameterMm: number | null,
): ResolvedCircle | null {
  const p1 = pts[0];
  const p2 = pts[1] ?? liveMm;
  if (!p1) return null;
  if (!p2) {
    if (typedDiameterMm === null || typedDiameterMm <= 1e-6) return null;
    return {
      centerMm: { x: roundCoordMm(p1.x + typedDiameterMm / 2), y: p1.y },
      diameterMm: typedDiameterMm,
    };
  }
  const dist = distanceMm(p1, p2);
  if (typedDiameterMm !== null && typedDiameterMm > 1e-6) {
    const dir = dist > 1e-6 ? { x: (p2.x - p1.x) / dist, y: (p2.y - p1.y) / dist } : { x: 1, y: 0 };
    const end = {
      x: p1.x + dir.x * typedDiameterMm,
      y: p1.y + dir.y * typedDiameterMm,
    };
    return { centerMm: midpointMm(p1, end), diameterMm: typedDiameterMm };
  }
  if (dist <= 1e-6) return null;
  return { centerMm: midpointMm(p1, p2), diameterMm: roundCoordMm(dist) };
}

export function resolveCircleGeometry(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
): ResolvedCircle | null {
  if (state.circleType === 'center-diameter') {
    if (!state.centerMm) return null;
    const activeRim = liveRimMm ?? state.rimMm;
    const dia =
      state.typedDiameterMm !== null
        ? state.typedDiameterMm
        : activeRim
          ? roundCoordMm(distanceMm(state.centerMm, activeRim) * 2)
          : null;
    if (dia === null || dia <= 1e-6) return null;
    return { centerMm: state.centerMm, diameterMm: dia };
  }
  if (state.circleType === '2-point') {
    return resolveTwoPointCircle(state.rimPointsMm, liveRimMm, state.typedDiameterMm);
  }
  const [p1, p2, p3] = state.rimPointsMm;
  const third = p3 ?? liveRimMm;
  if (!p1 || !p2 || !third) return null;
  const circum = computeThreePointCircle(p1, p2, third);
  if (!circum) return null;
  return {
    centerMm: circum.centerMm,
    diameterMm: state.typedDiameterMm ?? circum.diameterMm,
  };
}

export function resolveCircleDiameterMm(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
): number | null {
  return resolveCircleGeometry(state, liveRimMm)?.diameterMm ?? state.typedDiameterMm;
}

export function applyTypedCircleDiameter(
  state: CircleSessionState,
  diameterMm: number,
): CircleSessionState {
  const absDia = Math.abs(diameterMm);
  if (state.circleType === 'center-diameter') {
    const centerMm = state.centerMm ?? { x: 0, y: 0 };
    return {
      ...state,
      centerMm,
      rimMm: resolveCircleRimMm(centerMm, absDia, state.rimMm),
      typedDiameterMm: absDia,
    };
  }
  if (state.circleType === '2-point') {
    const p1 = state.rimPointsMm[0] ?? { x: 0, y: 0 };
    const p2 = state.rimPointsMm[1];
    const dist = p2 ? distanceMm(p1, p2) : 0;
    const dir =
      p2 && dist > 1e-6 ? { x: (p2.x - p1.x) / dist, y: (p2.y - p1.y) / dist } : { x: 1, y: 0 };
    const nextP2 = {
      x: roundCoordMm(p1.x + dir.x * absDia),
      y: roundCoordMm(p1.y + dir.y * absDia),
    };
    return { ...state, rimPointsMm: [p1, nextP2], typedDiameterMm: absDia };
  }
  return { ...state, typedDiameterMm: absDia };
}

export function applyTypedCircleCenter(
  state: CircleSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): CircleSessionState {
  if (state.circleType !== 'center-diameter') {
    return state;
  }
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
  const resolved = resolveCircleGeometry(state, liveRimMm);
  const center = resolved?.centerMm ?? state.centerMm;
  return {
    diameter: {
      value: resolved?.diameterMm ?? state.typedDiameterMm,
      locked: state.typedDiameterMm !== null,
    },
    centerX: { value: center ? center.x : null, locked: false },
    centerY: { value: center ? center.y : null, locked: false },
    type: { value: state.circleType, locked: false },
  };
}

function buildMultiPointCirclePreview(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (state.rimPointsMm.length === 0) {
    return hoverMm
      ? {
          points: [{ id: 'circle-hover', positionMm: hoverMm, style: 'hover' }],
          segments: [],
          snap: lastSnap ?? undefined,
        }
      : null;
  }
  const points: PreviewPoint[] = state.rimPointsMm.map((p, idx) => ({
    id: `circle-pt-${String(idx)}`,
    positionMm: p,
    style: 'active',
  }));
  const needed = state.circleType === '2-point' ? 2 : 3;
  const isCommitted = state.rimPointsMm.length >= needed && liveRimMm === null;
  if (!isCommitted && liveRimMm) {
    points.push({ id: 'circle-live', positionMm: liveRimMm, style: 'snap' });
  }
  const resolved = resolveCircleGeometry(state, liveRimMm);
  if (!resolved) {
    const segments: PreviewSegment[] = [];
    const first = state.rimPointsMm[0];
    const second = state.rimPointsMm[1] ?? liveRimMm;
    if (first && second) {
      segments.push({ startMm: first, endMm: second, dashed: true });
    }
    return { points, segments, snap: lastSnap ?? undefined };
  }
  points.push({ id: 'circle-center', positionMm: resolved.centerMm, style: 'active' });
  const labelPos = { x: resolved.centerMm.x, y: resolved.centerMm.y + resolved.diameterMm / 2 };
  const dimensions: PreviewDimension[] = [
    {
      label: 'Ø',
      value: formatDimValue(resolved.diameterMm, units),
      unit: units.displayUnit,
      locked: state.typedDiameterMm !== null,
      positionMm: labelPos,
    },
  ];
  return {
    points,
    segments: [],
    circles: [
      { centerMm: resolved.centerMm, diameterMm: resolved.diameterMm, dashed: !isCommitted },
    ],
    dimensions,
    snap: lastSnap ?? undefined,
  };
}

export function buildCirclePreview(
  state: CircleSessionState,
  liveRimMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (state.circleType !== 'center-diameter') {
    return buildMultiPointCirclePreview(state, liveRimMm, hoverMm, lastSnap, units);
  }
  if (!state.centerMm) {
    if (!hoverMm) return null;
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
  return {
    points,
    segments: [{ startMm: state.centerMm, endMm: rimPos, dashed: true }],
    circles: [{ centerMm: state.centerMm, diameterMm, dashed: !isCommittedRim }],
    dimensions: [
      {
        label: 'Ø',
        value: formatDimValue(diameterMm, units),
        unit: units.displayUnit,
        locked: state.typedDiameterMm !== null,
        positionMm: rimPos,
      },
    ],
    snap: lastSnap ?? undefined,
  };
}

export function hasPendingCircleWork(state: CircleSessionState): boolean {
  return state.centerMm !== null || state.rimPointsMm.length > 0;
}
