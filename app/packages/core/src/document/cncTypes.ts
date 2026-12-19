import type { CamTool, CamToolKind } from './camTypes';
import type { NodeId } from './ids';
import type { SketchLayer, SketchLayerIntent } from './layers';

export type CncMachineProfile = 'carvera-air';
export type CncOperation = 'off' | 'profile-outside' | 'profile-inside' | 'pocket' | 'engrave';
export type CncToolId = string;

export type CncToolSpecKind = 'flat-end-mill' | 'v-bit' | CamToolKind;

export type CncToolSpec = {
  readonly id: CncToolId;
  readonly number: number;
  readonly label: string;
  readonly shortLabel: string;
  readonly kind: CncToolSpecKind;
  readonly diameterMm: number;
  readonly angleDeg?: number | undefined;
  readonly tipDiameterMm?: number | undefined;
  readonly cornerRadiusMm?: number | undefined;
  readonly flutes?: number | undefined;
};

export type CncLayerOperation = {
  readonly operation: CncOperation;
  readonly depthMm: number;
  readonly tool: CncToolId;
  readonly toolSpec?: CncToolSpec | undefined;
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

export type BuiltInCncToolId = 't1' | 't2' | 't3';

export const CNC_TOOL_BY_ID: Readonly<Record<BuiltInCncToolId, CncToolSpec>> = {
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
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  return fallback;
}

const VALID_CNC_SPEC_KINDS = new Set<string>([
  'flat-end-mill',
  'v-bit',
  'flat',
  'ball',
  'bull',
  'vbit',
  'engrave',
  'drill',
  'chamfer',
  'tapered',
  'thread',
]);

export function formatCncToolKindLabel(kind: CncToolSpecKind): string {
  if (kind === 'flat-end-mill' || kind === 'flat') return 'Flat';
  if (kind === 'ball') return 'Ball';
  if (kind === 'bull') return 'Bull';
  if (kind === 'v-bit' || kind === 'vbit') return 'V-bit';
  if (kind === 'tapered') return 'Tapered';
  if (kind === 'drill') return 'Drill';
  if (kind === 'chamfer') return 'Chamfer';
  if (kind === 'engrave') return 'Engrave';
  return 'Thread';
}

export function camToolToCncToolSpec(tool: CamTool): CncToolSpec {
  const angleDeg = tool.kind === 'tapered' ? (tool.taperAngleDeg ?? 5.4) : tool.tipAngleDeg;
  const kindLabel = formatCncToolKindLabel(tool.kind);
  const sizeText =
    tool.kind === 'vbit' && angleDeg !== undefined
      ? `${kindLabel} ${String(angleDeg)}°`
      : tool.kind === 'tapered' && angleDeg !== undefined
        ? `${kindLabel} ${String(angleDeg)}°`
        : `${kindLabel} ${String(tool.diameterMm)} mm`;
  return {
    id: tool.id,
    number: Math.max(1, Math.min(999, Math.round(tool.toolNumber))),
    label: `T${String(tool.toolNumber)} · ${tool.name} (${sizeText})`,
    shortLabel: `T${String(tool.toolNumber)} · ${sizeText}`,
    kind: tool.kind,
    diameterMm: Math.max(0, tool.diameterMm),
    angleDeg,
    tipDiameterMm: tool.tipDiameterMm,
    cornerRadiusMm: tool.cornerRadiusMm,
    flutes: tool.flutes,
  };
}

export function resolveCncLayerTool(
  op: Pick<CncLayerOperation, 'tool' | 'toolSpec'>,
  libraryTools?: readonly CamTool[],
): CncToolSpec {
  if (op.toolSpec) return op.toolSpec;
  const builtIn = (CNC_TOOL_BY_ID as Readonly<Record<string, CncToolSpec | undefined>>)[op.tool];
  if (builtIn) return builtIn;
  const fromLib = libraryTools?.find((t) => t.id === op.tool);
  if (fromLib) return camToolToCncToolSpec(fromLib);
  return CNC_TOOL_BY_ID.t1;
}

function sanitizeCncToolSpec(raw: unknown): CncToolSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Partial<CncToolSpec>;
  if (typeof s.id !== 'string' || !s.id.trim()) return undefined;
  const num = typeof s.number === 'number' && Number.isFinite(s.number) ? Math.round(s.number) : 1;
  const kind: CncToolSpecKind =
    typeof s.kind === 'string' && VALID_CNC_SPEC_KINDS.has(s.kind) ? s.kind : 'flat';
  const diameterMm = clampCncNumber(s.diameterMm, 3.175, 0, 100);
  const angleDeg = s.angleDeg !== undefined ? clampCncNumber(s.angleDeg, 60, 0, 179) : undefined;
  const tipDiameterMm =
    s.tipDiameterMm !== undefined ? clampCncNumber(s.tipDiameterMm, 0, 0, 50) : undefined;
  const cornerRadiusMm =
    s.cornerRadiusMm !== undefined ? clampCncNumber(s.cornerRadiusMm, 0, 0, 50) : undefined;
  const flutes =
    s.flutes !== undefined ? Math.round(clampCncNumber(s.flutes, 2, 1, 12)) : undefined;
  const kindLabel = formatCncToolKindLabel(kind);
  const sizeText =
    (kind === 'vbit' || kind === 'v-bit' || kind === 'tapered') && angleDeg !== undefined
      ? `${kindLabel} ${String(angleDeg)}°`
      : `${kindLabel} ${String(diameterMm)} mm`;
  return {
    id: s.id.trim(),
    number: Math.max(1, Math.min(999, num)),
    label:
      typeof s.label === 'string' && s.label.trim() ? s.label : `T${String(num)} · ${sizeText}`,
    shortLabel:
      typeof s.shortLabel === 'string' && s.shortLabel.trim()
        ? s.shortLabel
        : `T${String(num)} · ${sizeText}`,
    kind,
    diameterMm,
    angleDeg,
    tipDiameterMm,
    cornerRadiusMm,
    flutes,
  };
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
    const toolSpec = sanitizeCncToolSpec(rawOp.toolSpec);
    nextLayers[layer.id] = {
      operation: normalizeCncOperation(rawOp.operation, defOp.operation),
      depthMm: clampCncNumber(rawOp.depthMm, defOp.depthMm, MIN_CNC_DEPTH_MM, MAX_CNC_DEPTH_MM),
      tool: normalizeCncToolId(rawOp.tool, defOp.tool),
      ...(toolSpec ? { toolSpec } : {}),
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
