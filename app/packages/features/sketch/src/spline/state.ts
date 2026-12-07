import type {
  NodeId,
  ParamFieldState,
  PreviewDimension,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  SnapResult,
  SplineCurveMode,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  computeSplineCurvatureComb,
  computeSplineTangentHandles,
  distanceMm,
  roundCoordMm,
  sampleSplinePoints,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { SplineKindOption } from './params';

export type SplineDraftPoint = {
  readonly positionMm: Vec2Mm;
  readonly existingPointId?: NodeId | undefined;
  readonly snap?: SnapResult | undefined;
};

export type SplineSessionState = {
  readonly points: readonly SplineDraftPoint[];
  readonly selectedIndex: number | null;
  readonly curveMode: SplineCurveMode;
  readonly closed: boolean;
  readonly showCurvature: boolean;
  readonly kind: SplineKindOption;
};

export const SPLINE_POINT_PICK_MM = 2.5;

export function createInitialSplineState(): SplineSessionState {
  return {
    points: [],
    selectedIndex: null,
    curveMode: 'through',
    closed: false,
    showCurvature: false,
    kind: 'sketch',
  };
}

export function resolveSelectedSplineIndex(state: SplineSessionState): number | null {
  if (state.points.length === 0) return null;
  if (
    state.selectedIndex !== null &&
    state.selectedIndex >= 0 &&
    state.selectedIndex < state.points.length
  ) {
    return state.selectedIndex;
  }
  return state.points.length - 1;
}

export function findDraftPointIndexAt(
  points: readonly SplineDraftPoint[],
  targetMm: Vec2Mm,
  maxDistMm = SPLINE_POINT_PICK_MM,
): number | null {
  let bestIdx: number | null = null;
  let bestDist = maxDistMm;
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt) continue;
    const d = distanceMm(pt.positionMm, targetMm);
    if (d <= bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function buildSplineParamValues(
  state: SplineSessionState,
): Readonly<Record<string, ParamFieldState>> {
  const activeIdx = resolveSelectedSplineIndex(state);
  const activePoint = activeIdx !== null ? state.points[activeIdx] : undefined;
  return {
    pointCount: { value: state.points.length, locked: false },
    pointX: { value: activePoint ? activePoint.positionMm.x : null, locked: false },
    pointY: { value: activePoint ? activePoint.positionMm.y : null, locked: false },
    curveMode: { value: state.curveMode, locked: false },
    closed: { value: state.closed ? 'on' : 'off', locked: false },
    curvature: { value: state.showCurvature ? 'show' : 'hide', locked: false },
    kind: { value: state.kind, locked: false },
  };
}

function buildEffectiveDraftPositions(
  state: SplineSessionState,
  hoverMm: Vec2Mm | null,
  dragIndex: number | null,
  dragPosMm: Vec2Mm | null,
): { readonly committed: readonly Vec2Mm[]; readonly withHover: readonly Vec2Mm[] } {
  const committed = state.points.map((pt, i) =>
    dragIndex === i && dragPosMm ? dragPosMm : pt.positionMm,
  );
  const canAppendHoverTail =
    hoverMm !== null &&
    dragIndex === null &&
    !state.closed &&
    committed.length >= 1 &&
    findDraftPointIndexAt(state.points, hoverMm) === null;
  return {
    committed,
    withHover: canAppendHoverTail ? [...committed, hoverMm] : committed,
  };
}

function appendSplineSegments(
  sampled: readonly Vec2Mm[],
  isConstruction: boolean,
  segments: PreviewSegment[],
): void {
  for (let i = 0; i + 1 < sampled.length; i += 1) {
    const startMm = sampled[i];
    const endMm = sampled[i + 1];
    if (startMm && endMm) {
      segments.push({ startMm, endMm, construction: isConstruction });
    }
  }
}

function appendControlPolygon(
  controlPts: readonly Vec2Mm[],
  closed: boolean,
  segments: PreviewSegment[],
): void {
  if (controlPts.length < 2) return;
  const limit = closed ? controlPts.length : controlPts.length - 1;
  for (let i = 0; i < limit; i += 1) {
    const startMm = controlPts[i];
    const endMm = controlPts[(i + 1) % controlPts.length];
    if (startMm && endMm) {
      segments.push({ startMm, endMm, dashed: true, tone: 'muted' });
    }
  }
}

function appendTangentAndCurvature(
  state: SplineSessionState,
  pts: readonly Vec2Mm[],
  sampled: readonly Vec2Mm[],
  activeIdx: number | null,
  points: PreviewPoint[],
  segments: PreviewSegment[],
): void {
  if (activeIdx !== null && pts.length >= 2) {
    const handles = computeSplineTangentHandles(pts, activeIdx, state.closed);
    if (handles) {
      segments.push({
        startMm: handles.inHandleMm,
        endMm: handles.outHandleMm,
        tone: 'remove',
      });
      points.push(
        { id: 'spline-tan-in', positionMm: handles.inHandleMm, style: 'active', tone: 'remove' },
        { id: 'spline-tan-out', positionMm: handles.outHandleMm, style: 'active', tone: 'remove' },
      );
    }
  }
  if (!state.showCurvature || pts.length < 3) return;
  const teeth = computeSplineCurvatureComb(sampled);
  for (let i = 0; i < teeth.length; i += 1) {
    const tooth = teeth[i];
    if (!tooth) continue;
    segments.push({ startMm: tooth.startMm, endMm: tooth.endMm, dashed: true, tone: 'muted' });
    const prev = teeth[i - 1];
    if (prev) {
      segments.push({ startMm: prev.endMm, endMm: tooth.endMm, dashed: true, tone: 'muted' });
    }
  }
}

function buildSplineChipLabel(
  activeIdx: number,
  pt: Vec2Mm,
  units: UnitSettings,
): PreviewDimension {
  const xText = formatDimValue(roundCoordMm(pt.x), units);
  const yText = formatDimValue(roundCoordMm(pt.y), units);
  return {
    label: `Point ${String(activeIdx + 1)}`,
    value: `X ${xText} · Y ${yText}`,
    unit: '',
    locked: false,
    paramKey: 'spline-readout',
    positionMm: { x: pt.x + 12, y: pt.y - 11 },
  };
}

export function buildSplinePreview(
  state: SplineSessionState,
  hoverMm: Vec2Mm | null,
  dragIndex: number | null,
  dragPosMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (state.points.length === 0) {
    if (!hoverMm) return null;
    return {
      points: [{ id: 'spline-hover', positionMm: hoverMm, style: 'hover' }],
      segments: [],
      label: 'click places first point',
      snap: lastSnap ?? undefined,
    };
  }

  const { committed, withHover } = buildEffectiveDraftPositions(
    state,
    hoverMm,
    dragIndex,
    dragPosMm,
  );
  const isConstruction = state.kind === 'construction';
  const activeIdx = resolveSelectedSplineIndex(state);
  const sampled = sampleSplinePoints(withHover, {
    closed: state.closed,
    mode: state.curveMode,
    segmentsPerSpan: 12,
  });

  const points: PreviewPoint[] = committed.map((pos, i) => ({
    id: `spline-pt-${String(i)}`,
    positionMm: pos,
    style: i === activeIdx ? 'active' : 'snap',
  }));
  if (withHover.length > committed.length && hoverMm) {
    points.push({ id: 'spline-hover', positionMm: hoverMm, style: 'hover' });
  }

  const segments: PreviewSegment[] = [];
  appendSplineSegments(sampled, isConstruction, segments);
  if (state.curveMode === 'control') {
    appendControlPolygon(committed, state.closed, segments);
  }
  appendTangentAndCurvature(state, committed, sampled, activeIdx, points, segments);

  const activePt = activeIdx !== null ? committed[activeIdx] : undefined;
  const dimensions =
    activeIdx !== null && activePt ? [buildSplineChipLabel(activeIdx, activePt, units)] : undefined;
  const finishHint =
    state.points.length >= 2 ? 'click adds · Enter or double-click finishes' : 'click adds';

  return {
    points,
    segments,
    dimensions,
    closedPolygonMm: !isConstruction && state.closed && committed.length >= 3 ? sampled : undefined,
    label: `${String(state.points.length)} point${state.points.length === 1 ? '' : 's'} · ${finishHint}`,
    snap: lastSnap ?? undefined,
  };
}

export function hasPendingSplineWork(state: SplineSessionState): boolean {
  return state.points.length >= 2;
}
