import type { NodeId } from './ids';
import type { SketchLayer, SketchLayerIntent } from './layers';

export type MachineKind = 'laser' | 'pen-plotter';
export type MachineController = 'grbl' | 'smoothie' | 'marlin' | 'linuxcnc';
export type LaserPowerMode = 'm4' | 'm3';
export type PenLiftMode = 'z' | 'servo';
export type MachineCutOrder = 'inside-first' | 'as-drawn';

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
  readonly penLiftMode: PenLiftMode;
  readonly penUpZMm: number;
  readonly penDownZMm: number;
  readonly penUpServo: number;
  readonly penDownServo: number;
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

/** Sanitizes a project or sketch name into a default `.gcode` filename. */
export function defaultGcodeFileName(name?: string): string {
  const cleaned = (name ?? '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const base = cleaned || 'bracket';
  return base.endsWith('.gcode') ? base : `${base}.gcode`;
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
    penLiftMode: 'z',
    penUpZMm: 5,
    penDownZMm: 0,
    penUpServo: 90,
    penDownServo: 30,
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
  return {
    ...base,
    ...saved,
    fileName: saved.fileName || base.fileName,
    layers: nextLayers,
  };
}
