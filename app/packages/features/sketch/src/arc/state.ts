import type {
  NodeId,
  ParamFieldState,
  PreviewArc,
  PreviewDimension,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  SnapResult,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  computeArcThroughPointFromRadius,
  computeArcThroughPointFromSweep,
  computeThreePointArc,
  distanceMm,
  midpointMm,
  roundCoordMm,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';

export type ArcSessionState = {
  readonly startMm: Vec2Mm | null;
  readonly startExistingPointId?: NodeId | undefined;
  readonly endMm: Vec2Mm | null;
  readonly endExistingPointId?: NodeId | undefined;
  readonly midMm: Vec2Mm | null;
  readonly typedRadiusMm: number | null;
  readonly typedSweepDeg: number | null;
};

export function createInitialArcState(): ArcSessionState {
  return {
    startMm: null,
    endMm: null,
    midMm: null,
    typedRadiusMm: null,
    typedSweepDeg: null,
  };
}

function inferBendSide(startMm: Vec2Mm, endMm: Vec2Mm, midMm: Vec2Mm | null): 1 | -1 {
  if (!midMm) {
    return 1;
  }
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  const cross = dx * (midMm.y - startMm.y) - dy * (midMm.x - startMm.x);
  return cross < 0 ? -1 : 1;
}

export function applyTypedArcRadius(state: ArcSessionState, radiusMm: number): ArcSessionState {
  if (!state.startMm || !state.endMm) {
    return { ...state, typedRadiusMm: Math.abs(radiusMm) };
  }
  const side = inferBendSide(state.startMm, state.endMm, state.midMm);
  const nextMid = computeArcThroughPointFromRadius(state.startMm, state.endMm, radiusMm, side);
  return {
    ...state,
    midMm: nextMid,
    typedRadiusMm: Math.abs(radiusMm),
    typedSweepDeg: null,
  };
}

export function applyTypedArcSweep(state: ArcSessionState, sweepDeg: number): ArcSessionState {
  if (!state.startMm || !state.endMm) {
    return { ...state, typedSweepDeg: Math.abs(sweepDeg) };
  }
  const side = inferBendSide(state.startMm, state.endMm, state.midMm);
  const nextMid = computeArcThroughPointFromSweep(state.startMm, state.endMm, sweepDeg, side);
  return {
    ...state,
    midMm: nextMid,
    typedSweepDeg: Math.abs(sweepDeg),
    typedRadiusMm: null,
  };
}

export function applyTypedArcStart(
  state: ArcSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): ArcSessionState {
  const prev = state.startMm ?? { x: 0, y: 0 };
  const nextStart = axis === 'x' ? { x: valueMm, y: prev.y } : { x: prev.x, y: valueMm };
  return {
    ...state,
    startMm: nextStart,
    startExistingPointId: undefined,
  };
}

export function buildArcParamValues(
  state: ArcSessionState,
  liveMidMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  let radiusVal: number | null = state.typedRadiusMm;
  let sweepVal: number | null = state.typedSweepDeg;
  const midCandidate = liveMidMm ?? state.midMm;
  if (state.startMm && state.endMm && midCandidate) {
    const geom = computeThreePointArc(state.startMm, state.endMm, midCandidate);
    if (!geom.isCollinear) {
      radiusVal = state.typedRadiusMm ?? roundCoordMm(geom.radiusMm);
      sweepVal = state.typedSweepDeg ?? roundCoordMm(geom.sweepDeg);
    }
  }
  return {
    radius: { value: radiusVal, locked: state.typedRadiusMm !== null },
    sweep: { value: sweepVal, locked: state.typedSweepDeg !== null },
    startX: { value: state.startMm ? state.startMm.x : null, locked: false },
    startY: { value: state.startMm ? state.startMm.y : null, locked: false },
    type: { value: '3-point', locked: false },
  };
}

function appendArcCurvePreview(
  state: ArcSessionState,
  startMm: Vec2Mm,
  activeEnd: Vec2Mm,
  activeMid: Vec2Mm,
  isCommittedMid: boolean,
  units: UnitSettings,
  segments: PreviewSegment[],
  arcs: PreviewArc[],
  dimensions: PreviewDimension[],
): void {
  const geom = computeThreePointArc(startMm, activeEnd, activeMid);
  if (geom.isCollinear) {
    segments.push({ startMm, endMm: activeEnd, dashed: true });
    return;
  }
  arcs.push({
    startMm,
    endMm: activeEnd,
    midMm: activeMid,
    centerMm: geom.centerMm,
    radiusMm: geom.radiusMm,
    sweepDeg: geom.sweepDeg,
    dashed: !isCommittedMid,
  });
  dimensions.push(
    {
      label: 'R',
      value: formatDimValue(geom.radiusMm, units),
      unit: units.displayUnit,
      locked: state.typedRadiusMm !== null,
      positionMm: activeMid,
    },
    {
      label: '∠',
      value: formatDimValue(geom.sweepDeg, units, true),
      unit: '°',
      locked: state.typedSweepDeg !== null,
      positionMm: activeMid,
    },
  );
}

export function buildArcPreview(
  state: ArcSessionState,
  livePointMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (!state.startMm) {
    return hoverMm
      ? {
          points: [{ id: 'arc-hover', positionMm: hoverMm, style: 'hover' }],
          segments: [],
          snap: lastSnap ?? undefined,
        }
      : null;
  }

  const points: PreviewPoint[] = [{ id: 'arc-start', positionMm: state.startMm, style: 'active' }];
  const segments: PreviewSegment[] = [];
  const dimensions: PreviewDimension[] = [];
  const arcs: PreviewArc[] = [];
  const activeEnd = state.endMm ?? livePointMm ?? hoverMm;
  if (!activeEnd) {
    return { points, segments, snap: lastSnap ?? undefined };
  }
  points.push({ id: 'arc-end', positionMm: activeEnd, style: state.endMm ? 'active' : 'snap' });

  const activeMid = state.endMm ? (livePointMm ?? state.midMm) : null;
  if (!activeMid) {
    segments.push({ startMm: state.startMm, endMm: activeEnd, dashed: true });
    dimensions.push({
      label: 'Chord',
      value: formatDimValue(roundCoordMm(distanceMm(state.startMm, activeEnd)), units),
      unit: units.displayUnit,
      locked: false,
      positionMm: midpointMm(state.startMm, activeEnd),
    });
    return { points, segments, dimensions, snap: lastSnap ?? undefined };
  }

  const isCommittedMid = state.midMm !== null && livePointMm === null;
  points.push({ id: 'arc-mid', positionMm: activeMid, style: isCommittedMid ? 'active' : 'snap' });
  appendArcCurvePreview(
    state,
    state.startMm,
    activeEnd,
    activeMid,
    isCommittedMid,
    units,
    segments,
    arcs,
    dimensions,
  );
  return { points, segments, arcs, dimensions, snap: lastSnap ?? undefined };
}

export function hasPendingArcWork(state: ArcSessionState): boolean {
  return state.startMm !== null;
}
