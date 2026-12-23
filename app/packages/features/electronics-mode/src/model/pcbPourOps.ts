import type {
  ElectronicsDrcPresetId,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbCopperPour,
  PcbKeepoutZone,
} from '@3da/core';
import { DRC_PRESETS } from './drcPresets';
import { roundMm } from './geometry';

/** Adds a board-spanning copper pour zone (defaults to GND or first available net). */
export function addCopperPour(
  data: ElectronicsProjectData,
  args: {
    readonly netId: string;
    readonly layer: PcbCopperLayer;
    readonly fillStyle?: 'solid' | 'hatched' | undefined;
    readonly isolateMm?: number | undefined;
    readonly rank?: number | undefined;
    readonly name?: string | undefined;
  },
): ElectronicsProjectData {
  const existing = data.pcb2d.pours ?? [];
  const netName = data.nets.find((n) => n.id === args.netId)?.name ?? 'Pour';
  const outline =
    data.pcb2d.boardOutlineMm.length >= 3
      ? data.pcb2d.boardOutlineMm
      : [
          { xMm: 0, yMm: 0 },
          { xMm: 60, yMm: 0 },
          { xMm: 60, yMm: 40 },
          { xMm: 0, yMm: 40 },
        ];
  const next: PcbCopperPour = {
    id: `pour-${String(existing.length + 1)}-${args.layer}`,
    name: args.name ?? `${netName} ${args.layer.toUpperCase()}`,
    netId: args.netId,
    layer: args.layer,
    outlineMm: outline,
    fillStyle: args.fillStyle ?? 'solid',
    hatchSpacingMm: 1.4,
    isolateMm: Math.max(0.15, roundMm(args.isolateMm ?? 0.4)),
    thermalRelief: true,
    thermalSpokeWidthMm: 0.35,
    removeOrphans: true,
    rank: Math.max(1, Math.min(6, Math.round(args.rank ?? existing.length + 1))),
  };
  return { ...data, pcb2d: { ...data.pcb2d, pours: [...existing, next] } };
}

/** Updates fields on one copper pour zone. */
export function updateCopperPour(
  data: ElectronicsProjectData,
  pourId: string,
  patch: Partial<
    Pick<PcbCopperPour, 'fillStyle' | 'thermalRelief' | 'removeOrphans' | 'isolateMm' | 'rank'>
  >,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      pours: (data.pcb2d.pours ?? []).map((p) => (p.id === pourId ? { ...p, ...patch } : p)),
    },
  };
}

/** Deletes a copper pour zone by ID. */
export function deleteCopperPour(
  data: ElectronicsProjectData,
  pourId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: { ...data.pcb2d, pours: (data.pcb2d.pours ?? []).filter((p) => p.id !== pourId) },
  };
}

/** Adds a rectangular keepout / restrict zone. */
export function addKeepoutZone(
  data: ElectronicsProjectData,
  args: {
    readonly name: string;
    readonly layer: PcbCopperLayer | 'all';
    readonly kind: 'copper' | 'via' | 'placement';
    readonly xMm: number;
    readonly yMm: number;
    readonly wMm: number;
    readonly hMm: number;
  },
): ElectronicsProjectData {
  const existing = data.pcb2d.keepouts ?? [];
  const zone: PcbKeepoutZone = {
    id: `ko-${String(existing.length + 1)}`,
    name: args.name.trim() || `Keepout ${String(existing.length + 1)}`,
    layer: args.layer,
    kind: args.kind,
    pointsMm: [
      { xMm: roundMm(args.xMm), yMm: roundMm(args.yMm) },
      { xMm: roundMm(args.xMm + args.wMm), yMm: roundMm(args.yMm) },
      { xMm: roundMm(args.xMm + args.wMm), yMm: roundMm(args.yMm + args.hMm) },
      { xMm: roundMm(args.xMm), yMm: roundMm(args.yMm + args.hMm) },
    ],
  };
  return { ...data, pcb2d: { ...data.pcb2d, keepouts: [...existing, zone] } };
}

export function deleteKeepoutZone(
  data: ElectronicsProjectData,
  zoneId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      keepouts: (data.pcb2d.keepouts ?? []).filter((k) => k.id !== zoneId),
    },
  };
}

export function setTeardropsEnabled(
  data: ElectronicsProjectData,
  enabled: boolean,
): ElectronicsProjectData {
  return { ...data, pcb2d: { ...data.pcb2d, teardropsEnabled: enabled } };
}

/** Switches the active DRC preset; enables teardrops automatically for Shop CNC Milled. */
export function setDrcPreset(
  data: ElectronicsProjectData,
  presetId: ElectronicsDrcPresetId,
): ElectronicsProjectData {
  const preset = DRC_PRESETS[presetId];
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      drcPreset: presetId,
      ...(preset.teardropsRecommended ? { teardropsEnabled: true } : {}),
    },
  };
}
