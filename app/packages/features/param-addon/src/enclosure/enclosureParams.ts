import type { ParametricValues } from '@3da/core';
import { FAN_SPECS, MM_PER_INCH } from './enclosureData';
import type {
  BackType,
  CarcassDims,
  CarcassLayout,
  DimensionMode,
  DoorStyle,
  DrawerSlideType,
  DuctNominal,
  EnclosureFace,
  EnclosureParams,
  EnclosureUnits,
  FanSize,
  FastenerKind,
  FitMode,
  GlandThread,
  GlazingMaterial,
  GrommetSize,
  HingeSide,
  HingeType,
  JoineryKind,
  LatchType,
  ReliefKind,
  SheetPresetId,
  SingleDoorOverlay,
  SlidingFingerPull,
  SlidingPanelMaterial,
  SlidingTrackType,
  VentSlotKind,
  WindowMount,
} from './enclosureTypes';

const num = (v: ParametricValues, k: string, dflt: number): number => {
  const raw = v[k];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
};

const bool = (v: ParametricValues, k: string, dflt: boolean): boolean =>
  typeof v[k] === 'boolean' ? v[k] : dflt;

const pick = <T extends string>(
  v: ParametricValues,
  k: string,
  allowed: readonly T[],
  dflt: T,
): T => {
  const raw = v[k];
  return typeof raw === 'string' && allowed.includes(raw as T) ? (raw as T) : dflt;
};

export const r2 = (n: number): number => Math.round(n * 100) / 100;
export const r3 = (n: number): number => Math.round(n * 1000) / 1000;

const SHEET_PRESET_IDS: readonly SheetPresetId[] = [
  'ply-23/32',
  'baltic-18',
  'ply-15/32',
  'ply-12mm',
  'ply-19/32',
  'ply-7/32',
  'custom',
];
const JOINERY_KINDS: readonly JoineryKind[] = ['butt', 'rabbet', 'dado', 'tabSlot', 'box'];
const FASTENER_KINDS: readonly FastenerKind[] = [
  'confirmat',
  'pocket',
  'cam',
  'screw',
  'dowel',
  'biscuit',
  'domino',
  'glueOnly',
];
const BACK_TYPES: readonly BackType[] = ['none', 'overlay', 'rabbet', 'groove'];
const DOOR_STYLES: readonly DoorStyle[] = [
  'none',
  'inset',
  'fullOverlay',
  'halfOverlay',
  'french',
  'single',
  'sliding',
  'liftOff',
];
const SINGLE_OVERLAYS: readonly SingleDoorOverlay[] = ['fullOverlay', 'inset', 'halfOverlay'];
const HINGE_SIDES: readonly HingeSide[] = ['left', 'right'];
const SLIDING_TRACKS: readonly SlidingTrackType[] = ['woodDado', 'plasticStrip', 'aluminumKit'];
const SLIDING_MATERIALS: readonly SlidingPanelMaterial[] = [
  'acrylic',
  'polycarbonate',
  'glass',
  'plywood',
];
const SLIDING_PULLS: readonly SlidingFingerPull[] = ['routedCup', 'throughHole', 'none'];
const HINGE_TYPES: readonly HingeType[] = ['euro', 'butt', 'piano', 'flag'];
const LATCH_TYPES: readonly LatchType[] = ['magnet', 'ball', 'draw', 'none'];
const FACES: readonly EnclosureFace[] = ['door', 'front', 'back', 'left', 'right', 'top'];
const PANEL_FACES: readonly Exclude<EnclosureFace, 'door'>[] = [
  'front',
  'back',
  'left',
  'right',
  'top',
];
const FAN_SIZES: readonly FanSize[] = ['none', '80', '92', '120', '140'];
const DUCT_SIZES: readonly DuctNominal[] = ['none', '75', '100', '150'];
const GLAND_THREADS: readonly GlandThread[] = [
  'none',
  'M16',
  'M20',
  'M25',
  'M32',
  'PG7',
  'PG9',
  'PG11',
  'PG13.5',
  'PG16',
  'PG21',
];

function readBaseAndVentParams(
  v: ParametricValues,
): Pick<
  EnclosureParams,
  | 'fanSize'
  | 'fanFace'
  | 'fanHoleSpacing'
  | 'fanHoleDia'
  | 'fanCutoutDia'
  | 'ventKind'
  | 'ventFace'
  | 'ventCount'
  | 'ventSlotW'
  | 'ventSlotH'
  | 'ventPitch'
  | 'ductNominal'
  | 'ductFace'
  | 'glandThread'
  | 'glandFace'
  | 'grommetSize'
  | 'baseEnabled'
  | 'baseHeight'
  | 'drawerCount'
  | 'drawerSlide'
  | 'drawerSlideLen'
  | 'casterCount'
  | 'casterRatingKg'
> {
  const fanSize = pick<FanSize>(v, 'fanSize', FAN_SIZES, '120');
  const defaultFan = fanSize === 'none' ? FAN_SPECS['120'] : FAN_SPECS[fanSize];
  const spacingRaw = num(v, 'fanHoleSpacing', 0);
  const cutoutRaw = num(v, 'fanCutoutDia', 0);
  return {
    fanSize,
    fanFace: pick(v, 'fanFace', PANEL_FACES, 'back'),
    fanHoleSpacing: spacingRaw > 0 ? spacingRaw : defaultFan.spacingMm,
    fanHoleDia: num(v, 'fanHoleDia', 4.3),
    fanCutoutDia: cutoutRaw > 0 ? cutoutRaw : defaultFan.cutoutDiaMm,
    ventKind: pick<VentSlotKind>(v, 'ventKind', ['none', 'slots', 'holes'], 'slots'),
    ventFace: pick(v, 'ventFace', PANEL_FACES, 'left'),
    ventCount: Math.max(1, Math.round(num(v, 'ventCount', 6))),
    ventSlotW: num(v, 'ventSlotW', 6),
    ventSlotH: num(v, 'ventSlotH', 80),
    ventPitch: num(v, 'ventPitch', 25),
    ductNominal: pick(v, 'ductNominal', DUCT_SIZES, 'none'),
    ductFace: pick(v, 'ductFace', PANEL_FACES, 'back'),
    glandThread: pick(v, 'glandThread', GLAND_THREADS, 'M20'),
    glandFace: pick(v, 'glandFace', PANEL_FACES, 'back'),
    grommetSize: pick<GrommetSize>(v, 'grommetSize', ['none', '60', '80'], 'none'),
    baseEnabled: bool(v, 'baseEnabled', false),
    baseHeight: num(v, 'baseHeight', 360),
    drawerCount: Math.max(0, Math.round(num(v, 'drawerCount', 2))),
    drawerSlide: pick<DrawerSlideType>(v, 'drawerSlide', ['side', 'under'], 'side'),
    drawerSlideLen: num(v, 'drawerSlideLen', 450),
    casterCount: Math.max(0, Math.round(num(v, 'casterCount', 4))),
    casterRatingKg: num(v, 'casterRatingKg', 35),
  };
}

type DoorFieldKeys =
  | 'doorStyle'
  | 'doorOverlayMode'
  | 'hingeSide'
  | 'doorHandle'
  | 'hingeType'
  | 'hingeCupC'
  | 'hingePlateH'
  | 'hingeFdFull'
  | 'hingeFdHalf'
  | 'hingeCountOverride'
  | 'reveal'
  | 'centerGap'
  | 'latchType'
  | 'doorGasket'
  | 'gasketFreeT'
  | 'gasketCompression'
  | 'slidingTrackType'
  | 'slidingTopGrooveMm'
  | 'slidingBottomGrooveMm'
  | 'slidingGrooveClearMm'
  | 'slidingOverlapMm'
  | 'slidingGrooveWebMm'
  | 'slidingPanelMaterial'
  | 'slidingPanelT'
  | 'slidingFingerPull'
  | 'windowEnabled'
  | 'windowFace'
  | 'windowW'
  | 'windowH'
  | 'windowMaterial'
  | 'windowT'
  | 'windowMount'
  | 'windowBite'
  | 'windowClearance'
  | 'windowCornerR'
  | 'windowDarkTint';

function readSlidingDoorParams(
  v: ParametricValues,
): Pick<
  EnclosureParams,
  | 'slidingTrackType'
  | 'slidingTopGrooveMm'
  | 'slidingBottomGrooveMm'
  | 'slidingGrooveClearMm'
  | 'slidingOverlapMm'
  | 'slidingGrooveWebMm'
  | 'slidingPanelMaterial'
  | 'slidingPanelT'
  | 'slidingFingerPull'
> {
  return {
    slidingTrackType: pick(v, 'slidingTrackType', SLIDING_TRACKS, 'woodDado'),
    slidingTopGrooveMm: Math.max(1, num(v, 'slidingTopGrooveMm', 10)),
    slidingBottomGrooveMm: Math.max(1, num(v, 'slidingBottomGrooveMm', 5)),
    slidingGrooveClearMm: num(v, 'slidingGrooveClearMm', 1.5),
    slidingOverlapMm: Math.max(0, num(v, 'slidingOverlapMm', 25)),
    slidingGrooveWebMm: Math.max(0.5, num(v, 'slidingGrooveWebMm', 6)),
    slidingPanelMaterial: pick(v, 'slidingPanelMaterial', SLIDING_MATERIALS, 'acrylic'),
    slidingPanelT: Math.max(2, num(v, 'slidingPanelT', 6)),
    slidingFingerPull: pick(v, 'slidingFingerPull', SLIDING_PULLS, 'routedCup'),
  };
}

function readDoorAndWindowParams(v: ParametricValues): Pick<EnclosureParams, DoorFieldKeys> {
  return {
    doorStyle: pick(v, 'doorStyle', DOOR_STYLES, 'french'),
    doorOverlayMode: pick(v, 'doorOverlayMode', SINGLE_OVERLAYS, 'fullOverlay'),
    hingeSide: pick(v, 'hingeSide', HINGE_SIDES, 'left'),
    doorHandle: bool(v, 'doorHandle', true),
    hingeType: pick(v, 'hingeType', HINGE_TYPES, 'euro'),
    hingeCupC: num(v, 'hingeCupC', 5),
    hingePlateH: num(v, 'hingePlateH', 0),
    hingeFdFull: num(v, 'hingeFdFull', 11),
    hingeFdHalf: num(v, 'hingeFdHalf', 1.5),
    hingeCountOverride: Math.max(0, Math.round(num(v, 'hingeCountOverride', 0))),
    reveal: num(v, 'reveal', 2.5),
    centerGap: num(v, 'centerGap', 3),
    latchType: pick(v, 'latchType', LATCH_TYPES, 'magnet'),
    doorGasket: bool(v, 'doorGasket', false),
    gasketFreeT: num(v, 'gasketFreeT', 4),
    gasketCompression: num(v, 'gasketCompression', 0.3),
    ...readSlidingDoorParams(v),
    windowEnabled: bool(v, 'windowEnabled', true),
    windowFace: pick(v, 'windowFace', FACES, 'door'),
    windowW: num(v, 'windowW', 200),
    windowH: num(v, 'windowH', 420),
    windowMaterial: pick<GlazingMaterial>(
      v,
      'windowMaterial',
      ['acrylic', 'polycarbonate', 'glass'],
      'acrylic',
    ),
    windowT: num(v, 'windowT', 4.8),
    windowMount: pick<WindowMount>(v, 'windowMount', ['rabbet', 'dado', 'overlay'], 'rabbet'),
    windowBite: num(v, 'windowBite', 12),
    windowClearance: num(v, 'windowClearance', 2),
    windowCornerR: num(v, 'windowCornerR', 4),
    windowDarkTint: bool(v, 'windowDarkTint', false),
  };
}

/** Reads and normalizes all Parametric Enclosure inputs (canonical mm internally). */
export function readEnclosureParams(v: ParametricValues): EnclosureParams {
  const rawW = num(v, 'W', 700);
  const rawD = num(v, 'D', 600);
  const rawH = num(v, 'H', 800);
  const t = Math.max(2, num(v, 't', 18.26));
  const tbOver = num(v, 'topBottomTOverride', 0);
  const doorOver = num(v, 'doorTOverride', 0);
  return {
    units: pick<EnclosureUnits>(v, 'units', ['mm', 'in'], 'mm'),
    dimensionMode: pick<DimensionMode>(v, 'dimensionMode', ['outside', 'inside'], 'outside'),
    W: Math.max(120, rawW),
    D: Math.max(120, rawD),
    H: Math.max(120, rawH),
    payloadSideClear: Math.max(0, num(v, 'payloadSideClear', 25)),
    payloadTopClear: Math.max(0, num(v, 'payloadTopClear', 40)),
    payloadFrontBackClear: Math.max(0, num(v, 'payloadFrontBackClear', 25)),
    payloadWeightKg: Math.max(0, num(v, 'payloadWeightKg', 15)),
    sheetPreset: pick(v, 'sheetPreset', SHEET_PRESET_IDS, 'ply-23/32'),
    t,
    topBottomTOverride: tbOver > 0 ? tbOver : 0,
    doorTOverride: doorOver > 0 ? doorOver : 0,
    sheetW: Math.max(300, num(v, 'sheetW', 1220)),
    sheetH: Math.max(300, num(v, 'sheetH', 2440)),
    grain: pick(v, 'grain', ['length', 'width', 'free'], 'length'),
    kerf: Math.max(0, num(v, 'kerf', 0)),
    fit: pick<FitMode>(v, 'fit', ['press', 'snug', 'slip'], 'snug'),
    joinery: pick(v, 'joinery', JOINERY_KINDS, 'dado'),
    layout: pick<CarcassLayout>(v, 'layout', ['sidesThrough', 'topBottomThrough'], 'sidesThrough'),
    dadoDepthRatio: Math.max(0.05, num(v, 'dadoDepthRatio', 0.33)),
    rabbetDepthRatio: Math.max(0.05, num(v, 'rabbetDepthRatio', 0.5)),
    fasteners: pick(v, 'fasteners', FASTENER_KINDS, 'confirmat'),
    bitDia: Math.max(0.5, num(v, 'bitDia', 6.35)),
    relief: pick<ReliefKind>(v, 'relief', ['dogbone', 'tbone', 'none'], 'dogbone'),
    tabSpacing: Math.max(25, num(v, 'tabSpacing', 90)),
    backType: pick(v, 'backType', BACK_TYPES, 'rabbet'),
    backT: Math.max(2, num(v, 'backT', 5.6)),
    backSetback: Math.max(0, num(v, 'backSetback', 1)),
    ...readDoorAndWindowParams(v),
    ...readBaseAndVentParams(v),
  };
}

/** Resolves outside and inside clear carcass dimensions honoring dimensionMode & per-panel t. */
export function resolveCarcassDims(p: EnclosureParams): CarcassDims {
  const tbT = p.topBottomTOverride > 0 ? p.topBottomTOverride : p.t;
  const backEffect =
    p.backType === 'rabbet' ? p.backT : p.backType === 'groove' ? p.backT + p.t * 0.5 : 0;
  const W = p.dimensionMode === 'inside' ? r3(p.W + 2 * p.payloadSideClear + 2 * p.t) : r3(p.W);
  const H = p.dimensionMode === 'inside' ? r3(p.H + p.payloadTopClear + 2 * tbT) : r3(p.H);
  const D =
    p.dimensionMode === 'inside' ? r3(p.D + 2 * p.payloadFrontBackClear + backEffect) : r3(p.D);
  const zBase = p.baseEnabled ? r3(p.baseHeight) : 0;
  return {
    W,
    D,
    H,
    Wi: r3(W - 2 * p.t),
    Di: r3(D - backEffect),
    Hi: r3(H - 2 * tbT),
    zBase,
  };
}

/** Formats a millimeter dimension with dual mm / inch display. */
export function formatDimPair(mm: number, units: EnclosureUnits): string {
  const inches = mm / MM_PER_INCH;
  if (units === 'in') {
    return `${inches.toFixed(2)} in (${String(r2(mm))} mm)`;
  }
  return `${String(r2(mm))} mm (${inches.toFixed(2)} in)`;
}
