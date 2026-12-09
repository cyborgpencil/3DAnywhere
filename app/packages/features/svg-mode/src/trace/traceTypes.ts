import type { NodeId, Vec2Mm } from '@3da/core';

export type TracePresetId = 'logo' | 'line-art' | 'part-photo' | 'drawing' | 'custom';
export type TraceMode = 'outline' | 'centerline' | 'edge';
export type TraceFitMode = 'free-curves' | 'lines-arcs';
export type TraceLayerTarget = 'same' | 'new';

export const TRACE_MAX_NODES = 20_000;
export const TRACE_STRAIGHTEN_TOL_DEG = 3;
export const TRACE_LAST_PARAMS_STORAGE_KEY = '3da.trace.lastParams';
export const TRACE_NEW_LAYER_NAME = 'Traced';
export const TRACE_NEW_LAYER_COLOR = '#2ec4c6';

export type TracePointPx = {
  readonly x: number;
  readonly y: number;
};

export type TracePolylinePx = {
  readonly closed: boolean;
  readonly points: readonly TracePointPx[];
};

export type TracePresetParams = {
  readonly mode: TraceMode;
  readonly thresholdPct: number;
  readonly blurPx: number;
  readonly ignoreSpecksPx: number;
  readonly smoothingPct: number;
  readonly cornerAngleDeg: number;
  readonly simplifyMm: number;
  readonly fitTo: TraceFitMode;
  readonly invert: boolean;
  readonly autoStraighten: boolean;
  readonly skipText: boolean;
};

export type TraceParams = TracePresetParams & {
  readonly preset: TracePresetId;
  readonly putOn: TraceLayerTarget;
};

export const TRACE_PRESET_DEFAULTS: Readonly<
  Record<Exclude<TracePresetId, 'custom'>, TracePresetParams>
> = {
  logo: {
    mode: 'outline',
    thresholdPct: 55,
    blurPx: 0,
    ignoreSpecksPx: 6,
    smoothingPct: 70,
    cornerAngleDeg: 60,
    simplifyMm: 0.05,
    fitTo: 'free-curves',
    invert: false,
    autoStraighten: false,
    skipText: false,
  },
  'line-art': {
    mode: 'centerline',
    thresholdPct: 50,
    blurPx: 0,
    ignoreSpecksPx: 4,
    smoothingPct: 60,
    cornerAngleDeg: 90,
    simplifyMm: 0.05,
    fitTo: 'free-curves',
    invert: false,
    autoStraighten: false,
    skipText: false,
  },
  'part-photo': {
    mode: 'edge',
    thresholdPct: 45,
    blurPx: 3.0,
    ignoreSpecksPx: 20,
    smoothingPct: 30,
    cornerAngleDeg: 45,
    simplifyMm: 0.1,
    fitTo: 'lines-arcs',
    invert: false,
    autoStraighten: true,
    skipText: false,
  },
  drawing: {
    mode: 'outline',
    thresholdPct: 60,
    blurPx: 0,
    ignoreSpecksPx: 5,
    smoothingPct: 20,
    cornerAngleDeg: 30,
    simplifyMm: 0.05,
    fitTo: 'lines-arcs',
    invert: false,
    autoStraighten: true,
    skipText: true,
  },
};

export const DEFAULT_TRACE_PARAMS: TraceParams = {
  preset: 'logo',
  ...TRACE_PRESET_DEFAULTS.logo,
  putOn: 'same',
};

export type TraceImagePlacement = {
  readonly imageId: NodeId;
  readonly rasterWidth: number;
  readonly rasterHeight: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly centerMm: Vec2Mm;
  readonly rotationDeg: number;
};

export type TraceWorkerInput = {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly placement: TraceImagePlacement;
  readonly boundaryMm: readonly Vec2Mm[];
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly params: TraceParams;
};

export type TraceLinePrimitiveMm = {
  readonly kind: 'line';
  readonly start: Vec2Mm;
  readonly end: Vec2Mm;
  readonly straightenConstraint?: 'horizontal' | 'vertical' | undefined;
};

export type TraceArcPrimitiveMm = {
  readonly kind: 'arc';
  readonly start: Vec2Mm;
  readonly mid: Vec2Mm;
  readonly end: Vec2Mm;
};

export type TraceCirclePrimitiveMm = {
  readonly kind: 'circle';
  readonly center: Vec2Mm;
  readonly radiusMm: number;
};

export type TraceSplinePrimitiveMm = {
  readonly kind: 'spline';
  readonly controlPoints: readonly Vec2Mm[];
  readonly closed: boolean;
};

export type TracePrimitiveMm =
  TraceLinePrimitiveMm | TraceArcPrimitiveMm | TraceCirclePrimitiveMm | TraceSplinePrimitiveMm;

export type TraceBadgeMm = {
  readonly xMm: number;
  readonly yMm: number;
  readonly kind: 'H' | 'V';
};

export type TraceResult = {
  readonly primitives: readonly TracePrimitiveMm[];
  readonly cornerNodesMm: readonly Vec2Mm[];
  readonly skippedSpecksMm: readonly Vec2Mm[];
  readonly hvBadgesMm: readonly TraceBadgeMm[];
  readonly nodeCount: number;
  readonly shapeCount: number;
  readonly lineCount: number;
  readonly arcCount: number;
  readonly circleCount: number;
  readonly splineCount: number;
  readonly hvCount: number;
  readonly skippedSpeckCount: number;
  readonly exceedsMaxNodes: boolean;
};

/** Applies a named preset onto existing TraceParams (keeps `putOn`). */
export function applyTracePreset(
  current: TraceParams,
  preset: Exclude<TracePresetId, 'custom'>,
): TraceParams {
  return {
    ...TRACE_PRESET_DEFAULTS[preset],
    preset,
    putOn: current.putOn,
  };
}

/** Formats the Trace panel header subtitle matching `design/trace/README.md`. */
export function formatTraceSubtitle(
  hasBoundary: boolean,
  boundaryPointCount: number,
  result: TraceResult | null,
): string {
  if (!hasBoundary) {
    return boundaryPointCount === 0
      ? 'draw or pick a boundary'
      : `boundary: ${String(boundaryPointCount)} ${boundaryPointCount === 1 ? 'point' : 'points'} so far`;
  }
  if (!result) return '1 boundary · tracing…';
  const parts = ['1 boundary'];
  if (result.circleCount > 0 || result.arcCount > 0 || result.lineCount > 0) {
    if (result.lineCount > 0) parts.push(`${String(result.lineCount)} lines`);
    if (result.arcCount > 0) parts.push(`${String(result.arcCount)} arcs`);
    if (result.circleCount > 0) parts.push(`${String(result.circleCount)} circles`);
  } else {
    parts.push(`${String(result.shapeCount)} shapes`);
  }
  parts.push(`${String(result.nodeCount)} nodes`);
  if (result.hvCount > 0) parts.push(`${String(result.hvCount)} H/V`);
  if (result.skippedSpeckCount > 0)
    parts.push(`${String(result.skippedSpeckCount)} specks skipped`);
  return parts.join(' · ');
}

/** Loads remembered Trace parameters from `localStorage` if available. */
export function loadLastTraceParams(): TraceParams {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_TRACE_PARAMS;
    const raw = localStorage.getItem(TRACE_LAST_PARAMS_STORAGE_KEY);
    if (!raw) return DEFAULT_TRACE_PARAMS;
    const parsed = JSON.parse(raw) as Partial<TraceParams> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_TRACE_PARAMS;
    return {
      ...DEFAULT_TRACE_PARAMS,
      ...parsed,
    };
  } catch {
    return DEFAULT_TRACE_PARAMS;
  }
}

/** Saves the last used Trace parameters to `localStorage`. */
export function saveLastTraceParams(params: TraceParams): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TRACE_LAST_PARAMS_STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Ignore storage quota errors in ephemeral/private contexts.
  }
}
