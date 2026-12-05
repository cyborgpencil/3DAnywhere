import type { NodeId } from './ids';
import type { SketchLayer, SketchLayerIntent } from './layers';

export type MachineKind = 'laser' | 'pen-plotter' | 'drag-knife';
export type DragKnifeFormat = 'gcode' | 'hpgl';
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

/** Returns the output file extension for the selected machine and drag-knife format. */
export function machineFileExtension(
  machine: MachineKind,
  knifeFormat: DragKnifeFormat = 'gcode',
): '.gcode' | '.plt' {
  return machine === 'drag-knife' && knifeFormat === 'hpgl' ? '.plt' : '.gcode';
}

/** Sanitizes a project or sketch name into a default `.gcode` filename. */
export function defaultGcodeFileName(name?: string): string {
  const cleaned = (name ?? '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const base = cleaned || 'bracket';
  return base.endsWith('.gcode') ? base : `${base}.gcode`;
}

/** Replaces `.gcode`/`.plt` on a filename with `ext` (falling back to sanitized `fallbackName`). */
export function swapMachineFileExtension(
  fileName: string | undefined,
  ext: '.gcode' | '.plt',
  fallbackName?: string,
): string {
  const trimmed = (fileName ?? '').trim();
  const seed = trimmed || defaultGcodeFileName(fallbackName);
  const stem = seed.replace(/\.(?:gcode|plt)$/i, '') || 'bracket';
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
    fileName: defaultGcodeFileName(projectName),
    layers: layerMap,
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
  const knifeFormat = saved.knifeFormat ?? base.knifeFormat;
  const ext = machineFileExtension(machine, knifeFormat);
  return {
    ...base,
    ...saved,
    kerfMm: saved.kerfMm ?? base.kerfMm,
    knifeFormat,
    knifeOffsetMm: saved.knifeOffsetMm ?? base.knifeOffsetMm,
    knifeSwivelDeg: saved.knifeSwivelDeg ?? base.knifeSwivelDeg,
    knifeDownZMm: saved.knifeDownZMm ?? base.knifeDownZMm,
    knifeUpZMm: saved.knifeUpZMm ?? base.knifeUpZMm,
    fileName: saved.fileName || swapMachineFileExtension(base.fileName, ext, projectName),
    layers: nextLayers,
  };
}
