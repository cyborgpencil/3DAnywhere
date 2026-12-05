import type { NodeId } from './ids';
import type { SketchLayer, SketchLayerIntent } from './layers';

export type CncMachineProfile = 'carvera-air';
export type CncOperation = 'off' | 'profile-outside' | 'profile-inside' | 'pocket' | 'engrave';
export type CncToolId = 't1' | 't2' | 't3';

export type CncToolSpec = {
  readonly id: CncToolId;
  readonly number: 1 | 2 | 3;
  readonly label: string;
  readonly shortLabel: string;
  readonly kind: 'flat-end-mill' | 'v-bit';
  readonly diameterMm: number;
  readonly angleDeg?: number | undefined;
};

export type CncLayerOperation = {
  readonly operation: CncOperation;
  readonly depthMm: number;
  readonly tool: CncToolId;
};

export type CncExportSettings = {
  readonly profile: CncMachineProfile;
  readonly stockZMm: number;
  readonly stockMarginMm: number;
  readonly stepDownMm: number;
  readonly stepoverPercent: number;
  readonly climb: boolean;
  readonly tabsEnabled: boolean;
  readonly tabCount: number;
  readonly tabWidthMm: number;
  readonly tabHeightMm: number;
  readonly feedMmPerMin: number;
  readonly plungeMmPerMin: number;
  readonly spindleRpm: number;
  readonly safeZMm: number;
  readonly layers: Readonly<Record<NodeId, CncLayerOperation>>;
};

export const CARVERA_AIR_WORK_AREA_MM = { x: 300, y: 200, z: 130 } as const;

export const CNC_TOOL_BY_ID: Readonly<Record<CncToolId, CncToolSpec>> = {
  t1: {
    id: 't1',
    number: 1,
    label: 'T1 · Flat 3.175 mm',
    shortLabel: 'T1 · 3.175 mm',
    kind: 'flat-end-mill',
    diameterMm: 3.175,
  },
  t2: {
    id: 't2',
    number: 2,
    label: 'T2 · Flat 6 mm',
    shortLabel: 'T2 · 6 mm',
    kind: 'flat-end-mill',
    diameterMm: 6,
  },
  t3: {
    id: 't3',
    number: 3,
    label: 'T3 · V-bit 60°',
    shortLabel: 'T3 · V-bit 60°',
    kind: 'v-bit',
    diameterMm: 0,
    angleDeg: 60,
  },
};

export const CNC_TOOLS: readonly CncToolSpec[] = [
  CNC_TOOL_BY_ID.t1,
  CNC_TOOL_BY_ID.t2,
  CNC_TOOL_BY_ID.t3,
];

export const DEFAULT_CNC_STOCK_Z_MM = 6;
export const MIN_CNC_STOCK_Z_MM = 0.5;
export const MAX_CNC_STOCK_Z_MM = 130;

export const DEFAULT_CNC_STOCK_MARGIN_MM = 5;
export const MIN_CNC_STOCK_MARGIN_MM = 0;
export const MAX_CNC_STOCK_MARGIN_MM = 50;

export const DEFAULT_CNC_STEP_DOWN_MM = 1;
export const MIN_CNC_STEP_DOWN_MM = 0.05;
export const MAX_CNC_STEP_DOWN_MM = 20;

export const DEFAULT_CNC_STEPOVER_PERCENT = 40;
export const MIN_CNC_STEPOVER_PERCENT = 5;
export const MAX_CNC_STEPOVER_PERCENT = 90;

export const CNC_TAB_COUNT = 4;
export const CNC_TAB_WIDTH_MM = 3;
export const CNC_TAB_HEIGHT_MM = 1;

export const DEFAULT_CNC_FEED_MM_PER_MIN = 800;
export const MIN_CNC_FEED_MM_PER_MIN = 1;
export const MAX_CNC_FEED_MM_PER_MIN = 6000;

export const DEFAULT_CNC_PLUNGE_MM_PER_MIN = 300;
export const MIN_CNC_PLUNGE_MM_PER_MIN = 1;
export const MAX_CNC_PLUNGE_MM_PER_MIN = 6000;

export const DEFAULT_CNC_SPINDLE_RPM = 12000;
export const MIN_CNC_SPINDLE_RPM = 3000;
export const MAX_CNC_SPINDLE_RPM = 13000;

export const DEFAULT_CNC_SAFE_Z_MM = 5;
export const MIN_CNC_SAFE_Z_MM = 1;
export const MAX_CNC_SAFE_Z_MM = 50;

export const MIN_CNC_DEPTH_MM = 0.05;
export const MAX_CNC_DEPTH_MM = 130;
export const CNC_DEPTH_WARNING_SLACK_MM = 0.5;

function clampCncNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function roundCncTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeCncOperation(value: unknown, fallback: CncOperation): CncOperation {
  if (
    value === 'off' ||
    value === 'profile-outside' ||
    value === 'profile-inside' ||
    value === 'pocket' ||
    value === 'engrave'
  ) {
    return value;
  }
  return fallback;
}

export function normalizeCncToolId(value: unknown, fallback: CncToolId): CncToolId {
  if (value === 't1' || value === 't2' || value === 't3') return value;
  return fallback;
}

/** Default CNC layer operation derived from a sketch layer's intent and stock thickness. */
export function defaultCncLayerOperationFor(
  intent: SketchLayerIntent,
  stockZMm = DEFAULT_CNC_STOCK_Z_MM,
): CncLayerOperation {
  if (intent === 'cut') {
    const depth = roundCncTwo(
      clampCncNumber(
        stockZMm + 0.2,
        DEFAULT_CNC_STOCK_Z_MM + 0.2,
        MIN_CNC_DEPTH_MM,
        MAX_CNC_DEPTH_MM,
      ),
    );
    return { operation: 'profile-outside', depthMm: depth, tool: 't1' };
  }
  if (intent === 'engrave') {
    return { operation: 'engrave', depthMm: 0.3, tool: 't3' };
  }
  return { operation: 'off', depthMm: 1, tool: 't1' };
}

/** Creates default CNC router settings (Carvera Air) for a sketch's layers. */
export function createDefaultCncSettings(layers: readonly SketchLayer[]): CncExportSettings {
  const layerOps: Record<NodeId, CncLayerOperation> = {};
  for (const layer of layers) {
    layerOps[layer.id] = defaultCncLayerOperationFor(layer.intent, DEFAULT_CNC_STOCK_Z_MM);
  }
  return {
    profile: 'carvera-air',
    stockZMm: DEFAULT_CNC_STOCK_Z_MM,
    stockMarginMm: DEFAULT_CNC_STOCK_MARGIN_MM,
    stepDownMm: DEFAULT_CNC_STEP_DOWN_MM,
    stepoverPercent: DEFAULT_CNC_STEPOVER_PERCENT,
    climb: true,
    tabsEnabled: true,
    tabCount: CNC_TAB_COUNT,
    tabWidthMm: CNC_TAB_WIDTH_MM,
    tabHeightMm: CNC_TAB_HEIGHT_MM,
    feedMmPerMin: DEFAULT_CNC_FEED_MM_PER_MIN,
    plungeMmPerMin: DEFAULT_CNC_PLUNGE_MM_PER_MIN,
    spindleRpm: DEFAULT_CNC_SPINDLE_RPM,
    safeZMm: DEFAULT_CNC_SAFE_Z_MM,
    layers: layerOps,
  };
}

function reconcileCncLayers(
  savedLayers: Readonly<Record<NodeId, CncLayerOperation>> | undefined,
  layers: readonly SketchLayer[],
  stockZMm: number,
): Readonly<Record<NodeId, CncLayerOperation>> {
  const nextLayers: Record<NodeId, CncLayerOperation> = {};
  for (const layer of layers) {
    const defOp = defaultCncLayerOperationFor(layer.intent, stockZMm);
    const rawOp = savedLayers?.[layer.id];
    if (!rawOp) {
      nextLayers[layer.id] = defOp;
      continue;
    }
    nextLayers[layer.id] = {
      operation: normalizeCncOperation(rawOp.operation, defOp.operation),
      depthMm: clampCncNumber(rawOp.depthMm, defOp.depthMm, MIN_CNC_DEPTH_MM, MAX_CNC_DEPTH_MM),
      tool: normalizeCncToolId(rawOp.tool, defOp.tool),
    };
  }
  return nextLayers;
}

/** Clamps and reconciles saved CNC settings against current sketch layers. */
export function reconcileCncSettings(
  saved: Partial<CncExportSettings> | undefined,
  layers: readonly SketchLayer[],
): CncExportSettings {
  const base = createDefaultCncSettings(layers);
  if (!saved) return base;
  const stockZMm = clampCncNumber(
    saved.stockZMm,
    base.stockZMm,
    MIN_CNC_STOCK_Z_MM,
    MAX_CNC_STOCK_Z_MM,
  );
  return {
    profile: 'carvera-air',
    stockZMm,
    stockMarginMm: clampCncNumber(
      saved.stockMarginMm,
      base.stockMarginMm,
      MIN_CNC_STOCK_MARGIN_MM,
      MAX_CNC_STOCK_MARGIN_MM,
    ),
    stepDownMm: clampCncNumber(
      saved.stepDownMm,
      base.stepDownMm,
      MIN_CNC_STEP_DOWN_MM,
      MAX_CNC_STEP_DOWN_MM,
    ),
    stepoverPercent: clampCncNumber(
      saved.stepoverPercent,
      base.stepoverPercent,
      MIN_CNC_STEPOVER_PERCENT,
      MAX_CNC_STEPOVER_PERCENT,
    ),
    climb: typeof saved.climb === 'boolean' ? saved.climb : base.climb,
    tabsEnabled: typeof saved.tabsEnabled === 'boolean' ? saved.tabsEnabled : base.tabsEnabled,
    tabCount: CNC_TAB_COUNT,
    tabWidthMm: CNC_TAB_WIDTH_MM,
    tabHeightMm: CNC_TAB_HEIGHT_MM,
    feedMmPerMin: Math.round(
      clampCncNumber(
        saved.feedMmPerMin,
        base.feedMmPerMin,
        MIN_CNC_FEED_MM_PER_MIN,
        MAX_CNC_FEED_MM_PER_MIN,
      ),
    ),
    plungeMmPerMin: Math.round(
      clampCncNumber(
        saved.plungeMmPerMin,
        base.plungeMmPerMin,
        MIN_CNC_PLUNGE_MM_PER_MIN,
        MAX_CNC_PLUNGE_MM_PER_MIN,
      ),
    ),
    spindleRpm: Math.round(
      clampCncNumber(saved.spindleRpm, base.spindleRpm, MIN_CNC_SPINDLE_RPM, MAX_CNC_SPINDLE_RPM),
    ),
    safeZMm: clampCncNumber(saved.safeZMm, base.safeZMm, MIN_CNC_SAFE_Z_MM, MAX_CNC_SAFE_Z_MM),
    layers: reconcileCncLayers(saved.layers, layers, stockZMm),
  };
}
