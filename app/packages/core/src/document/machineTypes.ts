import type { CncExportSettings } from './cncTypes';
import { createDefaultCncSettings, reconcileCncSettings } from './cncTypes';
import type { NodeId } from './ids';
import type { SketchLayer, SketchLayerIntent } from './layers';

export type MachineKind = 'laser' | 'pen-plotter' | 'drag-knife' | 'cnc-router';
export type DragKnifeFormat = 'gcode' | 'hpgl' | 'dxf';
export type LaserFormat = 'gcode' | 'dxf';
export type MachineFileExtension = '.gcode' | '.plt' | '.dxf' | '.nc';
export type ExportFileExtension = MachineFileExtension | '.svg';
export type MachineController = 'grbl' | 'smoothie' | 'marlin' | 'linuxcnc';
export type LaserPowerMode = 'm4' | 'm3';
export type PenLiftMode = 'z' | 'servo';
export type MachineCutOrder = 'inside-first' | 'as-drawn';

export const DEFAULT_LASER_KERF_MM = 0;
export const MIN_LASER_KERF_MM = 0;
export const MAX_LASER_KERF_MM = 2;

export const DEFAULT_KNIFE_OFFSET_MM = 0.25;
export const MIN_KNIFE_OFFSET_MM = 0.05;
export const MAX_KNIFE_OFFSET_MM = 2;

export const DEFAULT_KNIFE_SWIVEL_DEG = 30;
export const MIN_KNIFE_SWIVEL_DEG = 5;
export const MAX_KNIFE_SWIVEL_DEG = 90;

export const DEFAULT_KNIFE_DOWN_Z_MM = -0.6;
export const DEFAULT_KNIFE_UP_Z_MM = 2;
export const DRAG_KNIFE_FEED_MM_PER_MIN = 1500;

export type MachineLayerSetting = {
  readonly enabled: boolean;
  readonly powerPercent: number;
  readonly speedMmPerMin: number;
  readonly passes: number;
};

export type MachineExportSettings = {
  readonly machine: MachineKind;
  readonly controller: MachineController;
  readonly powerMode: LaserPowerMode;
  readonly laserFormat?: LaserFormat | undefined;
  readonly kerfMm?: number | undefined;
  readonly penLiftMode: PenLiftMode;
  readonly penUpZMm: number;
  readonly penDownZMm: number;
  readonly penUpServo: number;
  readonly penDownServo: number;
  readonly knifeFormat?: DragKnifeFormat | undefined;
  readonly knifeOffsetMm?: number | undefined;
  readonly knifeSwivelDeg?: number | undefined;
  readonly knifeDownZMm?: number | undefined;
  readonly knifeUpZMm?: number | undefined;
  readonly order: MachineCutOrder;
  readonly fileName?: string | undefined;
  readonly layers: Readonly<Record<NodeId, MachineLayerSetting>>;
  readonly cnc?: CncExportSettings | undefined;
};

/** Default per-layer machine parameters derived from a layer's intent and machine type. */
export function defaultLayerSettingFor(
  intent: SketchLayerIntent,
  machine: MachineKind,
): MachineLayerSetting {
  if (machine === 'pen-plotter') {
    return {
      enabled: intent !== 'extrude',
      powerPercent: 0,
      speedMmPerMin: 1800,
      passes: 1,
    };
  }
  if (machine === 'drag-knife') {
    return {
      enabled: intent === 'cut',
      powerPercent: 0,
      speedMmPerMin: DRAG_KNIFE_FEED_MM_PER_MIN,
      passes: 1,
    };
  }
  if (machine === 'cnc-router') {
    return {
      enabled: intent === 'cut' || intent === 'engrave',
      powerPercent: 0,
      speedMmPerMin: 800,
      passes: 1,
    };
  }
  switch (intent) {
    case 'cut':
      return { enabled: true, powerPercent: 80, speedMmPerMin: 600, passes: 2 };
    case 'engrave':
      return { enabled: true, powerPercent: 30, speedMmPerMin: 3000, passes: 1 };
    case 'score':
      return { enabled: true, powerPercent: 15, speedMmPerMin: 2400, passes: 1 };
    case 'draw':
      return { enabled: false, powerPercent: 50, speedMmPerMin: 1800, passes: 1 };
    case 'extrude':
      return { enabled: false, powerPercent: 0, speedMmPerMin: 1200, passes: 1 };
  }
}

/** Normalizes a laser export format value to `gcode` or `dxf`. */
export function normalizeLaserFormat(value: unknown): LaserFormat {
  return value === 'dxf' ? 'dxf' : 'gcode';
}

/** Normalizes a drag-knife export format value to `gcode`, `hpgl`, or `dxf`. */
export function normalizeDragKnifeFormat(value: unknown): DragKnifeFormat {
  if (value === 'hpgl' || value === 'dxf') return value;
  return 'gcode';
}

/** Returns true when the active machine and format produce DXF output. */
export function isMachineDxfFormat(
  settings: Pick<MachineExportSettings, 'machine' | 'laserFormat' | 'knifeFormat'>,
): boolean {
  if (settings.machine === 'drag-knife') return settings.knifeFormat === 'dxf';
  if (settings.machine === 'laser') return settings.laserFormat === 'dxf';
  return false;
}

/** Returns the output file extension for the selected machine and format. */
export function machineFileExtension(
  machine: MachineKind,
  knifeFormat: DragKnifeFormat = 'gcode',
  laserFormat: LaserFormat = 'gcode',
): MachineFileExtension {
  if (machine === 'cnc-router') return '.nc';
  if (machine === 'drag-knife') {
    if (knifeFormat === 'hpgl') return '.plt';
    if (knifeFormat === 'dxf') return '.dxf';
    return '.gcode';
  }
  if (machine === 'laser' && laserFormat === 'dxf') return '.dxf';
  return '.gcode';
}

const KNOWN_EXPORT_EXT_RE = /(?:\.(?:3da|gcode|plt|dxf|nc|svg))+$/i;

/** Sanitizes a project or sketch name into a default export filename with `ext`. */
export function defaultExportFileName(
  projectName: string | undefined,
  ext: ExportFileExtension,
): string {
  const stripped = (projectName ?? '').trim().replace(KNOWN_EXPORT_EXT_RE, '');
  const cleaned = stripped
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\.+$/g, '')
    .toLowerCase();
  const base = cleaned || 'bracket';
  return `${base}${ext}`;
}

/** Sanitizes a project or sketch name into a default `.gcode` filename. */
export function defaultGcodeFileName(name?: string): string {
  return defaultExportFileName(name, '.gcode');
}

/** Replaces `.gcode`/`.plt`/`.dxf`/`.nc`/`.3da` on a filename with `ext` (falling back to sanitized `fallbackName`). */
export function swapMachineFileExtension(
  fileName: string | undefined,
  ext: MachineFileExtension,
  fallbackName?: string,
): string {
  const trimmed = (fileName ?? '').trim();
  if (!trimmed) return defaultExportFileName(fallbackName, ext);
  const stem = trimmed.replace(/(?:\.(?:3da|gcode|plt|dxf|nc))+$/i, '') || 'bracket';
  return `${stem}${ext}`;
}

/** Builds default machine export settings for a sketch's layers. */
export function createDefaultMachineExportSettings(
  layers: readonly SketchLayer[],
  machine: MachineKind = 'laser',
  projectName?: string,
): MachineExportSettings {
  const layerMap: Record<NodeId, MachineLayerSetting> = {};
  for (const layer of layers) {
    layerMap[layer.id] = defaultLayerSettingFor(layer.intent, machine);
  }
  return {
    machine,
    controller: 'grbl',
    powerMode: 'm4',
    laserFormat: 'gcode',
    kerfMm: DEFAULT_LASER_KERF_MM,
    penLiftMode: 'z',
    penUpZMm: 5,
    penDownZMm: 0,
    penUpServo: 90,
    penDownServo: 30,
    knifeFormat: 'gcode',
    knifeOffsetMm: DEFAULT_KNIFE_OFFSET_MM,
    knifeSwivelDeg: DEFAULT_KNIFE_SWIVEL_DEG,
    knifeDownZMm: DEFAULT_KNIFE_DOWN_Z_MM,
    knifeUpZMm: DEFAULT_KNIFE_UP_Z_MM,
    order: 'inside-first',
    fileName: defaultExportFileName(projectName, machineFileExtension(machine)),
    layers: layerMap,
    cnc: createDefaultCncSettings(layers),
  };
}

/** Merges saved document machine settings with current sketch layers, filling new layers with defaults. */
export function reconcileMachineExportSettings(
  saved: MachineExportSettings | undefined,
  layers: readonly SketchLayer[],
  fallbackMachine: MachineKind = 'laser',
  projectName?: string,
): MachineExportSettings {
  const machine = saved?.machine ?? fallbackMachine;
  const base = createDefaultMachineExportSettings(layers, machine, projectName);
  if (!saved) return base;
  const nextLayers: Record<NodeId, MachineLayerSetting> = {};
  for (const layer of layers) {
    nextLayers[layer.id] = saved.layers[layer.id] ?? defaultLayerSettingFor(layer.intent, machine);
  }
  const laserFormat = normalizeLaserFormat(saved.laserFormat);
  const knifeFormat = normalizeDragKnifeFormat(saved.knifeFormat);
  const ext = machineFileExtension(machine, knifeFormat, laserFormat);
  const typedFile = saved.fileName && saved.fileName.trim() !== '' ? saved.fileName : undefined;
  return {
    ...base,
    ...saved,
    kerfMm: saved.kerfMm ?? base.kerfMm,
    laserFormat,
    knifeFormat,
    knifeOffsetMm: saved.knifeOffsetMm ?? base.knifeOffsetMm,
    knifeSwivelDeg: saved.knifeSwivelDeg ?? base.knifeSwivelDeg,
    knifeDownZMm: saved.knifeDownZMm ?? base.knifeDownZMm,
    knifeUpZMm: saved.knifeUpZMm ?? base.knifeUpZMm,
    fileName: typedFile ?? defaultExportFileName(projectName, ext),
    layers: nextLayers,
    cnc: reconcileCncSettings(saved.cnc, layers),
  };
}
