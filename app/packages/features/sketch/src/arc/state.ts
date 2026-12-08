import type {
  NodeId,
  ParamFieldState,
  PreviewArc,
  PreviewDimension,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  SketchNode,
  SnapResult,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  computeArcThroughPointFromRadius,
  computeArcThroughPointFromSweep,
  computeCenterArcFromPoints,
  computeCenterArcFromSweep,
  computeTangentArcFromVector,
  computeThreePointArc,
  distanceMm,
  midpointMm,
  roundCoordMm,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { ArcTypeOption } from './params';

export type ArcSessionState = {
  readonly arcType: ArcTypeOption;
  readonly centerMm: Vec2Mm | null;
  readonly centerCcw: boolean;
  readonly startMm: Vec2Mm | null;
  readonly startExistingPointId?: NodeId | undefined;
  readonly endMm: Vec2Mm | null;
  readonly endExistingPointId?: NodeId | undefined;
  readonly midMm: Vec2Mm | null;
  readonly tangentDirMm: Vec2Mm | null;
  readonly tangentSourceEntityId?: NodeId | undefined;
  readonly typedRadiusMm: number | null;
  readonly typedSweepDeg: number | null;
};

export function createInitialArcState(arcType: ArcTypeOption = '3-point'): ArcSessionState {
  return {
    arcType,
    centerMm: null,
    centerCcw: true,
    startMm: null,
    endMm: null,
    midMm: null,
    tangentDirMm: null,
    typedRadiusMm: null,
    typedSweepDeg: null,
  };
}

/** Finds an outgoing tangent vector and source entity id for an endpoint on an existing line/arc. */
export function resolveOutgoingTangentAtPoint(
  sketch: SketchNode | null,
  pointId: NodeId | undefined,
): { readonly entityId: NodeId; readonly dir: Vec2Mm } | null {
  if (!sketch || !pointId) return null;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'line') {
      const a = sketch.entities[ent.startPointId];
      const b = sketch.entities[ent.endPointId];
      if (a?.kind !== 'point' || b?.kind !== 'point') continue;
      if (ent.endPointId === pointId) {
        const len = Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
        if (len > 1e-6)
          return { entityId: ent.id, dir: { x: (b.xMm - a.xMm) / len, y: (b.yMm - a.yMm) / len } };
      } else if (ent.startPointId === pointId) {
        const len = Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm);
        if (len > 1e-6)
          return { entityId: ent.id, dir: { x: (a.xMm - b.xMm) / len, y: (a.yMm - b.yMm) / len } };
      }
    } else if (ent.kind === 'arc') {
      const s = sketch.entities[ent.startPointId];
      const e = sketch.entities[ent.endPointId];
      const m = sketch.entities[ent.midPointId];
      if (s?.kind !== 'point' || e?.kind !== 'point' || m?.kind !== 'point') continue;
      const g = computeThreePointArc(
        { x: s.xMm, y: s.yMm },
        { x: e.xMm, y: e.yMm },
        { x: m.xMm, y: m.yMm },
      );
      if (g.isCollinear) continue;
      if (ent.endPointId === pointId) {
        const rad = (g.endAngleDeg * Math.PI) / 180;
        const sign = g.ccw ? 1 : -1;
        return { entityId: ent.id, dir: { x: -sign * Math.sin(rad), y: sign * Math.cos(rad) } };
      } else if (ent.startPointId === pointId) {
        const rad = (g.startAngleDeg * Math.PI) / 180;
        const sign = g.ccw ? -1 : 1;
        return { entityId: ent.id, dir: { x: -sign * Math.sin(rad), y: sign * Math.cos(rad) } };
      }
    }
  }
  return null;
}

function inferBendSide(startMm: Vec2Mm, endMm: Vec2Mm, midMm: Vec2Mm | null): 1 | -1 {
  if (!midMm) return 1;
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  const cross = dx * (midMm.y - startMm.y) - dy * (midMm.x - startMm.x);
  return cross < 0 ? -1 : 1;
}

export function applyTypedArcRadius(state: ArcSessionState, radiusMm: number): ArcSessionState {
  const absR = Math.abs(radiusMm);
  if (state.arcType === 'center' && state.centerMm) {
    const baseStart = state.startMm ?? { x: state.centerMm.x + absR, y: state.centerMm.y };
    const dist = distanceMm(state.centerMm, baseStart);
    const dir =
      dist > 1e-6
        ? { x: (baseStart.x - state.centerMm.x) / dist, y: (baseStart.y - state.centerMm.y) / dist }
        : { x: 1, y: 0 };
    const nextStart = {
      x: roundCoordMm(state.centerMm.x + dir.x * absR),
      y: roundCoordMm(state.centerMm.y + dir.y * absR),
    };
    const derived = state.endMm
      ? computeCenterArcFromPoints(state.centerMm, nextStart, state.endMm, state.centerCcw)
      : null;
    return {
      ...state,
      startMm: nextStart,
      startExistingPointId: undefined,
      endMm: derived?.endMm ?? state.endMm,
      midMm: derived?.midMm ?? state.midMm,
      typedRadiusMm: absR,
      typedSweepDeg: null,
    };
  }
  if (!state.startMm || !state.endMm) {
    return { ...state, typedRadiusMm: absR };
  }
  const side = inferBendSide(state.startMm, state.endMm, state.midMm);
  const nextMid = computeArcThroughPointFromRadius(state.startMm, state.endMm, absR, side);
  return { ...state, midMm: nextMid, typedRadiusMm: absR, typedSweepDeg: null };
}

export function applyTypedArcSweep(state: ArcSessionState, sweepDeg: number): ArcSessionState {
  const absSweep = Math.abs(sweepDeg);
  if (state.arcType === 'center' && state.centerMm && state.startMm) {
    const derived = computeCenterArcFromSweep(
      state.centerMm,
      state.startMm,
      absSweep,
      state.centerCcw,
    );
    if (derived) {
      return {
        ...state,
        endMm: derived.endMm,
        midMm: derived.midMm,
        typedSweepDeg: absSweep,
        typedRadiusMm: null,
      };
    }
  }
  if (!state.startMm || !state.endMm) {
    return { ...state, typedSweepDeg: absSweep };
  }
  const side = inferBendSide(state.startMm, state.endMm, state.midMm);
  const nextMid = computeArcThroughPointFromSweep(state.startMm, state.endMm, absSweep, side);
  return { ...state, midMm: nextMid, typedSweepDeg: absSweep, typedRadiusMm: null };
}

export function applyTypedArcStart(
  state: ArcSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): ArcSessionState {
  const prev = state.startMm ?? { x: 0, y: 0 };
  const nextStart = axis === 'x' ? { x: valueMm, y: prev.y } : { x: prev.x, y: valueMm };
  return { ...state, startMm: nextStart, startExistingPointId: undefined };
}

export function resolveArcEndpointsForPreviewOrCommit(
  state: ArcSessionState,
  livePointMm: Vec2Mm | null,
): { readonly startMm: Vec2Mm; readonly endMm: Vec2Mm; readonly midMm: Vec2Mm } | null {
  if (state.arcType === '3-point') {
    const mid = state.endMm ? (livePointMm ?? state.midMm) : null;
    if (!state.startMm || !state.endMm || !mid) return null;
    return { startMm: state.startMm, endMm: state.endMm, midMm: mid };
  }
  if (state.arcType === 'center') {
    if (!state.centerMm || !state.startMm) return null;
    if (state.endMm && state.midMm && livePointMm === null) {
      return { startMm: state.startMm, endMm: state.endMm, midMm: state.midMm };
    }
    const hint = livePointMm ?? state.endMm;
    if (!hint) return null;
    const derived = computeCenterArcFromPoints(
      state.centerMm,
      state.startMm,
      hint,
      state.centerCcw,
    );
    return derived
      ? { startMm: derived.startMm, endMm: derived.endMm, midMm: derived.midMm }
      : null;
  }
  // tangent
  if (!state.startMm) return null;
  const end = state.endMm ?? livePointMm;
  if (!end) return null;
  const dir = state.tangentDirMm ?? { x: 1, y: 0 };
  const derived = computeTangentArcFromVector(state.startMm, dir, end);
  return derived ? { startMm: derived.startMm, endMm: derived.endMm, midMm: derived.midMm } : null;
}

export function buildArcParamValues(
  state: ArcSessionState,
  livePointMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  let radiusVal: number | null = state.typedRadiusMm;
  let sweepVal: number | null = state.typedSweepDeg;
  const resolved = resolveArcEndpointsForPreviewOrCommit(state, livePointMm);
  if (resolved) {
    const geom = computeThreePointArc(resolved.startMm, resolved.endMm, resolved.midMm);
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
    type: { value: state.arcType, locked: false },
  };
}

function appendArcCurvePreview(
  state: ArcSessionState,
  startMm: Vec2Mm,
  activeEnd: Vec2Mm,
  activeMid: Vec2Mm,
  isCommitted: boolean,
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
    dashed: !isCommitted,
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

function buildCenterArcPreview(
  state: ArcSessionState,
  centerMm: Vec2Mm,
  livePointMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry {
  const points: PreviewPoint[] = [{ id: 'arc-center', positionMm: centerMm, style: 'active' }];
  const segments: PreviewSegment[] = [];
  const dimensions: PreviewDimension[] = [];
  const arcs: PreviewArc[] = [];
  const start = state.startMm ?? livePointMm ?? hoverMm;
  if (!start) return { points, segments, snap: lastSnap ?? undefined };
  points.push({ id: 'arc-start', positionMm: start, style: state.startMm ? 'active' : 'snap' });
  if (!state.startMm) {
    segments.push({ startMm: centerMm, endMm: start, dashed: true });
    return { points, segments, snap: lastSnap ?? undefined };
  }
  const resolved = resolveArcEndpointsForPreviewOrCommit(state, livePointMm);
  if (!resolved) {
    segments.push({ startMm: centerMm, endMm: state.startMm, dashed: true });
    return { points, segments, snap: lastSnap ?? undefined };
  }
  const isCommitted = state.endMm !== null && livePointMm === null;
  points.push({
    id: 'arc-end',
    positionMm: resolved.endMm,
    style: isCommitted ? 'active' : 'snap',
  });
  segments.push({ startMm: centerMm, endMm: resolved.startMm, dashed: true });
  appendArcCurvePreview(
    state,
    resolved.startMm,
    resolved.endMm,
    resolved.midMm,
    isCommitted,
    units,
    segments,
    arcs,
    dimensions,
  );
  return { points, segments, arcs, dimensions, snap: lastSnap ?? undefined };
}

function buildTangentArcPreview(
  state: ArcSessionState,
  startMm: Vec2Mm,
  livePointMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry {
  const points: PreviewPoint[] = [{ id: 'arc-start', positionMm: startMm, style: 'active' }];
  const segments: PreviewSegment[] = [];
  const dimensions: PreviewDimension[] = [];
  const arcs: PreviewArc[] = [];
  const resolved = resolveArcEndpointsForPreviewOrCommit(state, livePointMm ?? hoverMm);
  const activeEnd = state.endMm ?? livePointMm ?? hoverMm;
  if (!activeEnd) return { points, segments, snap: lastSnap ?? undefined };
  const isCommitted = state.endMm !== null && livePointMm === null;
  points.push({ id: 'arc-end', positionMm: activeEnd, style: isCommitted ? 'active' : 'snap' });
  if (!resolved) {
    segments.push({ startMm, endMm: activeEnd, dashed: true });
    return { points, segments, snap: lastSnap ?? undefined };
  }
  appendArcCurvePreview(
    state,
    resolved.startMm,
    resolved.endMm,
    resolved.midMm,
    isCommitted,
    units,
    segments,
    arcs,
    dimensions,
  );
  return { points, segments, arcs, dimensions, snap: lastSnap ?? undefined };
}

export function buildArcPreview(
  state: ArcSessionState,
  livePointMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  const hasStart = state.arcType === 'center' ? state.centerMm !== null : state.startMm !== null;
  if (!hasStart) {
    return hoverMm
      ? {
          points: [{ id: 'arc-hover', positionMm: hoverMm, style: 'hover' }],
          segments: [],
          snap: lastSnap ?? undefined,
        }
      : null;
  }
  if (state.arcType === 'center' && state.centerMm) {
    return buildCenterArcPreview(state, state.centerMm, livePointMm, hoverMm, lastSnap, units);
  }
  if (!state.startMm) return null;
  if (state.arcType === 'tangent') {
    return buildTangentArcPreview(state, state.startMm, livePointMm, hoverMm, lastSnap, units);
  }

  const points: PreviewPoint[] = [{ id: 'arc-start', positionMm: state.startMm, style: 'active' }];
  const segments: PreviewSegment[] = [];
  const dimensions: PreviewDimension[] = [];
  const arcs: PreviewArc[] = [];
  const activeEnd = state.endMm ?? livePointMm ?? hoverMm;
  if (!activeEnd) return { points, segments, snap: lastSnap ?? undefined };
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
  return state.startMm !== null || state.centerMm !== null;
}
