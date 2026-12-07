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
  computeEllipseAngleDeg,
  computeEllipseFromCornerBox,
  distanceMm,
  ellipseAxisEndpointsMm,
  normalizeAngleDeg,
  normalizeEllipseRadii,
  roundCoordMm,
  sampleEllipsePoints,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { EllipseKindOption, EllipseModeOption } from './params';

const PREVIEW_SEGMENTS = 64;
const DEG_TO_RAD = Math.PI / 180;

export type EllipseSessionState = {
  readonly mode: EllipseModeOption;
  readonly kind: EllipseKindOption;
  readonly centerMm: Vec2Mm | null;
  readonly centerExistingPointId?: NodeId | undefined;
  readonly centerSnap?: SnapResult | undefined;
  readonly cornerAMm: Vec2Mm | null;
  readonly cornerBMm: Vec2Mm | null;
  readonly majorRadiusMm: number | null;
  readonly minorRadiusMm: number | null;
  readonly angleDeg: number | null;
  readonly majorCommitted: boolean;
  readonly minorCommitted: boolean;
  readonly lockedFields: {
    readonly major: boolean;
    readonly minor: boolean;
    readonly angle: boolean;
  };
};

export type ResolvedEllipse = {
  readonly centerMm: Vec2Mm;
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly angleDeg: number;
  readonly isComplete: boolean;
};

export function createInitialEllipseState(
  mode: EllipseModeOption = 'center-axes',
  kind: EllipseKindOption = 'sketch',
): EllipseSessionState {
  return {
    mode,
    kind,
    centerMm: null,
    cornerAMm: null,
    cornerBMm: null,
    majorRadiusMm: null,
    minorRadiusMm: null,
    angleDeg: null,
    majorCommitted: false,
    minorCommitted: false,
    lockedFields: { major: false, minor: false, angle: false },
  };
}

export function computeMinorPerpMm(centerMm: Vec2Mm, angleDeg: number, targetMm: Vec2Mm): number {
  const rad = angleDeg * DEG_TO_RAD;
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const dx = targetMm.x - centerMm.x;
  const dy = targetMm.y - centerMm.y;
  const perp = Math.abs(dx * nx + dy * ny);
  return roundCoordMm(Math.max(0.1, perp));
}

function resolveCornerBoxEllipse(
  state: EllipseSessionState,
  liveMm: Vec2Mm | null,
): ResolvedEllipse | null {
  if (state.centerMm && state.majorRadiusMm && state.minorRadiusMm && state.minorCommitted) {
    return {
      centerMm: state.centerMm,
      majorRadiusMm: state.majorRadiusMm,
      minorRadiusMm: state.minorRadiusMm,
      angleDeg: state.angleDeg ?? 0,
      isComplete: true,
    };
  }
  const second = liveMm ?? state.cornerBMm;
  if (!state.cornerAMm || !second) return null;
  const box = computeEllipseFromCornerBox(state.cornerAMm, second);
  if (!box) return null;
  const minor =
    state.lockedFields.minor && state.minorRadiusMm !== null
      ? state.minorRadiusMm
      : box.minorRadiusMm;
  const major =
    state.lockedFields.major && state.majorRadiusMm !== null
      ? state.majorRadiusMm
      : box.majorRadiusMm;
  const norm = normalizeEllipseRadii(
    major,
    minor,
    state.lockedFields.angle && state.angleDeg !== null ? state.angleDeg : box.angleDeg,
  );
  return {
    centerMm: box.centerMm,
    ...norm,
    isComplete: state.cornerBMm !== null && liveMm === null,
  };
}

/** Resolves the live or committed ellipse geometry from session state + pointer position. */
export function resolveEllipseGeometry(
  state: EllipseSessionState,
  liveMm: Vec2Mm | null,
): ResolvedEllipse | null {
  if (state.mode === 'corner-box' && state.cornerAMm) {
    return resolveCornerBoxEllipse(state, liveMm);
  }
  if (!state.centerMm) return null;

  let major = state.majorRadiusMm;
  let angle = state.angleDeg ?? 0;
  let minor = state.minorRadiusMm;

  if (!state.majorCommitted && liveMm) {
    const d = roundCoordMm(distanceMm(state.centerMm, liveMm));
    if (!state.lockedFields.major && d > 1e-6) major = d;
    if (!state.lockedFields.angle && d > 1e-6)
      angle = computeEllipseAngleDeg(state.centerMm, liveMm);
    if (!state.lockedFields.minor && major !== null)
      minor = roundCoordMm(Math.max(0.1, major * 0.5));
  } else if (state.majorCommitted && !state.minorCommitted && liveMm && major !== null) {
    if (!state.lockedFields.minor) minor = computeMinorPerpMm(state.centerMm, angle, liveMm);
  }

  if (major === null || major <= 1e-6) return null;
  const resolvedMinor =
    minor !== null && minor > 1e-6 ? minor : roundCoordMm(Math.max(0.1, major * 0.5));
  const isComplete =
    (state.majorCommitted && state.minorCommitted) ||
    (state.lockedFields.major && state.lockedFields.minor);
  const normalized = isComplete
    ? normalizeEllipseRadii(major, resolvedMinor, angle)
    : { majorRadiusMm: major, minorRadiusMm: resolvedMinor, angleDeg: normalizeAngleDeg(angle) };
  return { centerMm: state.centerMm, ...normalized, isComplete };
}

export function applyTypedMajor(
  state: EllipseSessionState,
  fullMajorMm: number,
): EllipseSessionState {
  const half = roundCoordMm(Math.max(0.05, Math.abs(fullMajorMm) * 0.5));
  const centerMm = state.centerMm ?? { x: 0, y: 0 };
  const minor = state.minorRadiusMm ?? roundCoordMm(Math.min(16, Math.max(0.1, half * 0.8)));
  return {
    ...state,
    centerMm,
    majorRadiusMm: half,
    minorRadiusMm: minor,
    angleDeg: state.angleDeg ?? 0,
    majorCommitted: true,
    lockedFields: { ...state.lockedFields, major: true },
  };
}

export function applyTypedMinor(
  state: EllipseSessionState,
  fullMinorMm: number,
): EllipseSessionState {
  const half = roundCoordMm(Math.max(0.05, Math.abs(fullMinorMm) * 0.5));
  const centerMm = state.centerMm ?? { x: 0, y: 0 };
  const major = state.majorRadiusMm ?? roundCoordMm(Math.max(30, half));
  return {
    ...state,
    centerMm,
    majorRadiusMm: major,
    minorRadiusMm: half,
    angleDeg: state.angleDeg ?? 0,
    majorCommitted: true,
    minorCommitted: true,
    lockedFields: { ...state.lockedFields, minor: true },
  };
}

export function applyTypedAngle(state: EllipseSessionState, angleDeg: number): EllipseSessionState {
  return {
    ...state,
    centerMm: state.centerMm ?? { x: 0, y: 0 },
    angleDeg: normalizeAngleDeg(angleDeg),
    lockedFields: { ...state.lockedFields, angle: true },
  };
}

export function applyTypedCenter(
  state: EllipseSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): EllipseSessionState {
  const prev = state.centerMm ?? { x: 0, y: 0 };
  const nextCenter =
    axis === 'x'
      ? { x: roundCoordMm(valueMm), y: prev.y }
      : { x: prev.x, y: roundCoordMm(valueMm) };
  return {
    ...state,
    centerMm: nextCenter,
    centerExistingPointId: undefined,
    centerSnap: undefined,
  };
}

export function buildEllipseParamValues(
  state: EllipseSessionState,
  liveMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  const resolved = resolveEllipseGeometry(state, liveMm);
  return {
    major: {
      value: resolved ? roundCoordMm(resolved.majorRadiusMm * 2) : null,
      locked: state.lockedFields.major,
    },
    minor: {
      value: resolved ? roundCoordMm(resolved.minorRadiusMm * 2) : null,
      locked: state.lockedFields.minor,
    },
    angle: {
      value: resolved ? roundCoordMm(resolved.angleDeg) : state.angleDeg,
      locked: state.lockedFields.angle,
    },
    centerX: { value: resolved ? resolved.centerMm.x : (state.centerMm?.x ?? null), locked: false },
    centerY: { value: resolved ? resolved.centerMm.y : (state.centerMm?.y ?? null), locked: false },
    mode: { value: state.mode, locked: false },
    kind: { value: state.kind, locked: false },
  };
}

export function buildEllipseHint(state: EllipseSessionState): string {
  if (state.mode === 'corner-box') {
    if (!state.cornerAMm) return 'pick first box corner';
    if (!state.cornerBMm) return 'drag opposite corner · Enter ✓';
    return 'drag corners or type size · Enter ✓';
  }
  if (!state.centerMm) return 'pick center or drag major axis';
  if (!state.majorCommitted) return 'drag the major axis, then the minor · Enter ✓';
  if (!state.minorCommitted) return 'drag the minor axis · Enter ✓';
  return 'drag the major axis, then the minor · Enter ✓';
}

function buildPreviewDimensions(
  resolved: ResolvedEllipse,
  units: UnitSettings,
  locked: EllipseSessionState['lockedFields'],
): PreviewDimension[] {
  const axes = ellipseAxisEndpointsMm(
    resolved.centerMm,
    resolved.majorRadiusMm,
    resolved.minorRadiusMm,
    resolved.angleDeg,
  );
  const dims: PreviewDimension[] = [
    {
      label: 'Major',
      value: formatDimValue(roundCoordMm(resolved.majorRadiusMm * 2), units),
      unit: '',
      locked: locked.major,
      paramKey: 'ellipse-readout',
      positionMm: { x: axes.majorPosMm.x + 8, y: axes.majorPosMm.y + 4 },
    },
    {
      label: 'Minor',
      value: formatDimValue(roundCoordMm(resolved.minorRadiusMm * 2), units),
      unit: '',
      locked: locked.minor,
      paramKey: 'ellipse-readout',
      positionMm: { x: axes.minorNegMm.x + 8, y: axes.minorNegMm.y - 6 },
    },
  ];
  if (Math.abs(resolved.angleDeg) > 0.05 || locked.angle) {
    dims.push({
      label: '',
      value: `${resolved.angleDeg.toFixed(1)}°`,
      unit: '',
      locked: locked.angle,
      paramKey: 'ellipse-angle-readout',
      positionMm: { x: resolved.centerMm.x + 12, y: resolved.centerMm.y + 4 },
    });
  }
  return dims;
}

export function buildEllipsePreview(
  state: EllipseSessionState,
  liveMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  const resolved = resolveEllipseGeometry(state, liveMm);
  if (!resolved) {
    const anchor = state.centerMm ?? state.cornerAMm ?? hoverMm;
    if (!anchor) return null;
    const style: PreviewPoint['style'] = state.centerMm || state.cornerAMm ? 'active' : 'hover';
    return {
      points: [{ id: 'ellipse-anchor', positionMm: anchor, style }],
      segments: [],
      label: buildEllipseHint(state),
      snap: lastSnap ?? undefined,
    };
  }

  const isConstruction = state.kind === 'construction';
  const sampled = sampleEllipsePoints(
    resolved.centerMm,
    resolved.majorRadiusMm,
    resolved.minorRadiusMm,
    resolved.angleDeg,
    PREVIEW_SEGMENTS,
  );
  const axes = ellipseAxisEndpointsMm(
    resolved.centerMm,
    resolved.majorRadiusMm,
    resolved.minorRadiusMm,
    resolved.angleDeg,
  );
  const segments: PreviewSegment[] = [];
  for (let i = 1; i < sampled.length; i += 1) {
    const startMm = sampled[i - 1];
    const endMm = sampled[i];
    if (startMm && endMm) {
      segments.push({ startMm, endMm, construction: isConstruction });
    }
  }
  segments.push(
    { startMm: axes.majorNegMm, endMm: axes.majorPosMm, dashed: true, tone: 'muted' },
    { startMm: axes.minorNegMm, endMm: axes.minorPosMm, dashed: true, tone: 'muted' },
  );

  const points: PreviewPoint[] = [
    { id: 'ellipse-center', positionMm: resolved.centerMm, style: 'hover' },
    { id: 'ellipse-maj-pos', positionMm: axes.majorPosMm, style: 'snap' },
    { id: 'ellipse-maj-neg', positionMm: axes.majorNegMm, style: 'snap' },
    { id: 'ellipse-min-pos', positionMm: axes.minorPosMm, style: 'snap' },
    { id: 'ellipse-min-neg', positionMm: axes.minorNegMm, style: 'snap' },
  ];

  const openLoop = sampled.length > 1 ? sampled.slice(0, -1) : sampled;
  return {
    points,
    segments,
    dimensions: buildPreviewDimensions(resolved, units, state.lockedFields),
    closedPolygonMm: !isConstruction && resolved.isComplete ? openLoop : undefined,
    label: buildEllipseHint(state),
    snap: lastSnap ?? undefined,
  };
}

export function hasPendingEllipseWork(state: EllipseSessionState): boolean {
  return state.centerMm !== null || state.cornerAMm !== null;
}
