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
  POLYGON_DEFAULT_SIDES,
  clampPolygonSides,
  computePolygonVertexRadiusMm,
  computeRegularPolygonVertices,
  distanceMm,
  midpointMm,
  roundCoordMm,
  type PolygonFitMode,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { PolygonKindOption } from './params';

export type PolygonSessionState = {
  readonly centerMm: Vec2Mm | null;
  readonly centerExistingPointId?: NodeId | undefined;
  readonly centerSnap?: SnapResult | undefined;
  readonly rimMm: Vec2Mm | null;
  readonly typedRadiusMm: number | null;
  readonly sides: number;
  readonly fit: PolygonFitMode;
  readonly kind: PolygonKindOption;
};

export function createInitialPolygonState(): PolygonSessionState {
  return {
    centerMm: null,
    rimMm: null,
    typedRadiusMm: null,
    sides: POLYGON_DEFAULT_SIDES,
    fit: 'inscribed',
    kind: 'sketch',
  };
}

export function resolvePolygonRadiusMm(
  state: PolygonSessionState,
  liveRimMm: Vec2Mm | null,
): number | null {
  if (state.typedRadiusMm !== null) {
    return state.typedRadiusMm;
  }
  const activeRim = liveRimMm ?? state.rimMm;
  if (!state.centerMm || !activeRim) {
    return null;
  }
  return roundCoordMm(distanceMm(state.centerMm, activeRim));
}

export function resolvePolygonAngleRad(
  state: PolygonSessionState,
  liveRimMm: Vec2Mm | null,
): number {
  const activeRim = liveRimMm ?? state.rimMm;
  if (!state.centerMm || !activeRim || distanceMm(state.centerMm, activeRim) <= 1e-6) {
    return 0;
  }
  return Math.atan2(activeRim.y - state.centerMm.y, activeRim.x - state.centerMm.x);
}

export function resolvePolygonRimMm(
  centerMm: Vec2Mm,
  radiusMm: number,
  referenceRimMm: Vec2Mm | null,
): Vec2Mm {
  const r = Math.abs(radiusMm);
  if (!referenceRimMm || distanceMm(centerMm, referenceRimMm) <= 1e-6) {
    return { x: roundCoordMm(centerMm.x + r), y: centerMm.y };
  }
  const angle = Math.atan2(referenceRimMm.y - centerMm.y, referenceRimMm.x - centerMm.x);
  return {
    x: roundCoordMm(centerMm.x + r * Math.cos(angle)),
    y: roundCoordMm(centerMm.y + r * Math.sin(angle)),
  };
}

export function applyTypedPolygonRadius(
  state: PolygonSessionState,
  radiusMm: number,
): PolygonSessionState {
  const centerMm = state.centerMm ?? { x: 0, y: 0 };
  const absR = roundCoordMm(Math.abs(radiusMm));
  return {
    ...state,
    centerMm,
    rimMm: resolvePolygonRimMm(centerMm, absR, state.rimMm),
    typedRadiusMm: absR,
  };
}

export function applyTypedPolygonCenter(
  state: PolygonSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): PolygonSessionState {
  const prev = state.centerMm ?? { x: 0, y: 0 };
  const nextCenter = axis === 'x' ? { x: valueMm, y: prev.y } : { x: prev.x, y: valueMm };
  const nextRim =
    state.typedRadiusMm !== null
      ? resolvePolygonRimMm(nextCenter, state.typedRadiusMm, state.rimMm)
      : state.rimMm;
  return {
    ...state,
    centerMm: nextCenter,
    centerExistingPointId: undefined,
    rimMm: nextRim,
  };
}

export function buildPolygonParamValues(
  state: PolygonSessionState,
  liveRimMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  return {
    radius: {
      value: resolvePolygonRadiusMm(state, liveRimMm),
      locked: state.typedRadiusMm !== null,
    },
    sides: { value: clampPolygonSides(state.sides), locked: false },
    centerX: { value: state.centerMm ? state.centerMm.x : null, locked: false },
    centerY: { value: state.centerMm ? state.centerMm.y : null, locked: false },
    fit: { value: state.fit, locked: false },
    kind: { value: state.kind, locked: false },
  };
}

function buildPolygonPreviewGeometry(
  state: PolygonSessionState,
  centerMm: Vec2Mm,
  radiusMm: number,
  liveRimMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry {
  const sides = clampPolygonSides(state.sides);
  const angleRad = resolvePolygonAngleRad(state, liveRimMm);
  const vertices = computeRegularPolygonVertices(centerMm, radiusMm, sides, angleRad, state.fit);
  const vertexRadius = computePolygonVertexRadiusMm(radiusMm, sides, state.fit);
  const isCommittedRim = state.rimMm !== null && liveRimMm === null;
  const isConstruction = state.kind === 'construction';

  const rimStyle: PreviewPoint['style'] = isCommittedRim ? 'active' : 'snap';
  const points: PreviewPoint[] = [
    { id: 'polygon-center', positionMm: centerMm, style: 'active' },
    ...vertices.map((v, i) => ({
      id: `polygon-v-${String(i)}`,
      positionMm: v,
      style: rimStyle,
    })),
  ];

  const segments: PreviewSegment[] = [];
  for (let i = 0; i < vertices.length; i += 1) {
    const startMm = vertices[i];
    const endMm = vertices[(i + 1) % vertices.length];
    if (startMm && endMm) {
      segments.push({ startMm, endMm, dashed: !isCommittedRim, construction: isConstruction });
    }
  }
  const spokeEnd =
    state.fit === 'circumscribed' && vertices[0] && vertices[1]
      ? midpointMm(vertices[0], vertices[1])
      : vertices[0];
  if (spokeEnd) {
    segments.push({ startMm: centerMm, endMm: spokeEnd, dashed: true });
  }

  const labelAnchor = spokeEnd ?? centerMm;
  const dimensions: PreviewDimension[] = [
    {
      label: 'R',
      value: formatDimValue(radiusMm, units),
      unit: units.displayUnit,
      locked: state.typedRadiusMm !== null,
      positionMm: midpointMm(centerMm, labelAnchor),
    },
  ];

  return {
    points,
    segments,
    circles: [{ centerMm, diameterMm: roundCoordMm(vertexRadius * 2), dashed: true }],
    dimensions,
    closedPolygonMm: !isConstruction && isCommittedRim ? vertices : undefined,
    label: `${String(sides)} sides · drag sets size and turn · Enter ✓`,
    snap: lastSnap ?? undefined,
  };
}

export function buildPolygonPreview(
  state: PolygonSessionState,
  liveRimMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  if (!state.centerMm) {
    if (!hoverMm) return null;
    return {
      points: [{ id: 'polygon-hover', positionMm: hoverMm, style: 'hover' }],
      segments: [],
      label: `${String(state.sides)} sides · pick center`,
      snap: lastSnap ?? undefined,
    };
  }

  const radiusMm = resolvePolygonRadiusMm(state, liveRimMm);
  if (radiusMm === null || radiusMm <= 1e-6) {
    return {
      points: [{ id: 'polygon-center', positionMm: state.centerMm, style: 'active' }],
      segments: [],
      label: `${String(state.sides)} sides · drag sets size and turn`,
      snap: lastSnap ?? undefined,
    };
  }

  return buildPolygonPreviewGeometry(state, state.centerMm, radiusMm, liveRimMm, lastSnap, units);
}

export function hasPendingPolygonWork(state: PolygonSessionState): boolean {
  return state.centerMm !== null;
}
