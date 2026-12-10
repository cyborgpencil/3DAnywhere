import type { CamPostFlavor, Vec3Mm } from '@3da/core';

export type CamToolChangeStyle = 'manual-m6' | 'm0-pause' | 'auto-m6';

export type CamMachineProfile = {
  readonly id: CamPostFlavor;
  readonly name: string;
  readonly workAreaMm: Vec3Mm;
  readonly gantryClearanceMm: number;
  readonly minRpm: number;
  readonly maxRpm: number;
  readonly maxFeedMmMin: number;
  readonly toolChangeStyle: CamToolChangeStyle;
  readonly defaultSafeZMm: number;
  readonly supportsM6: boolean;
  readonly supportsProbingMacros: boolean;
};

export const CAM_MACHINE_PROFILES: Readonly<Record<CamPostFlavor, CamMachineProfile>> = {
  'carvera-air': {
    id: 'carvera-air',
    name: 'Carvera Air (3-Axis)',
    workAreaMm: { x: 300, y: 200, z: 130 },
    gantryClearanceMm: 120,
    minRpm: 3000,
    maxRpm: 13_000,
    maxFeedMmMin: 4000,
    toolChangeStyle: 'manual-m6',
    defaultSafeZMm: 5,
    supportsM6: true,
    supportsProbingMacros: true,
  },
  grbl: {
    id: 'grbl',
    name: 'Generic GRBL 1.1',
    workAreaMm: { x: 300, y: 300, z: 80 },
    gantryClearanceMm: 80,
    minRpm: 0,
    maxRpm: 24_000,
    maxFeedMmMin: 3000,
    toolChangeStyle: 'm0-pause',
    defaultSafeZMm: 5,
    supportsM6: false,
    supportsProbingMacros: false,
  },
  smoothie: {
    id: 'smoothie',
    name: 'Smoothieware CNC',
    workAreaMm: { x: 300, y: 200, z: 120 },
    gantryClearanceMm: 110,
    minRpm: 0,
    maxRpm: 24_000,
    maxFeedMmMin: 4000,
    toolChangeStyle: 'manual-m6',
    defaultSafeZMm: 5,
    supportsM6: true,
    supportsProbingMacros: false,
  },
  linuxcnc: {
    id: 'linuxcnc',
    name: 'LinuxCNC (RS274NGC)',
    workAreaMm: { x: 400, y: 300, z: 150 },
    gantryClearanceMm: 140,
    minRpm: 0,
    maxRpm: 24_000,
    maxFeedMmMin: 5000,
    toolChangeStyle: 'auto-m6',
    defaultSafeZMm: 10,
    supportsM6: true,
    supportsProbingMacros: false,
  },
  'xtool-d1-pro': {
    id: 'xtool-d1-pro',
    name: 'xTool D1 Pro 20W (430x390)',
    workAreaMm: { x: 430, y: 390, z: 6 },
    gantryClearanceMm: 50,
    minRpm: 0,
    maxRpm: 1000,
    maxFeedMmMin: 18_000,
    toolChangeStyle: 'm0-pause',
    defaultSafeZMm: 0,
    supportsM6: false,
    supportsProbingMacros: false,
  },
  'xtool-d1-pro-ext': {
    id: 'xtool-d1-pro-ext',
    name: 'xTool D1 Pro + Ext (430x930)',
    workAreaMm: { x: 430, y: 930, z: 6 },
    gantryClearanceMm: 50,
    minRpm: 0,
    maxRpm: 1000,
    maxFeedMmMin: 18_000,
    toolChangeStyle: 'm0-pause',
    defaultSafeZMm: 0,
    supportsM6: false,
    supportsProbingMacros: false,
  },
  'diode-laser-grbl': {
    id: 'diode-laser-grbl',
    name: 'Diode Laser GRBL (400x400)',
    workAreaMm: { x: 400, y: 400, z: 6 },
    gantryClearanceMm: 50,
    minRpm: 0,
    maxRpm: 1000,
    maxFeedMmMin: 12_000,
    toolChangeStyle: 'm0-pause',
    defaultSafeZMm: 0,
    supportsM6: false,
    supportsProbingMacros: false,
  },
};

export const CAM_MACHINE_PROFILE_LIST: readonly CamMachineProfile[] = [
  CAM_MACHINE_PROFILES['carvera-air'],
  CAM_MACHINE_PROFILES.grbl,
  CAM_MACHINE_PROFILES.smoothie,
  CAM_MACHINE_PROFILES.linuxcnc,
  CAM_MACHINE_PROFILES['xtool-d1-pro'],
  CAM_MACHINE_PROFILES['xtool-d1-pro-ext'],
  CAM_MACHINE_PROFILES['diode-laser-grbl'],
];

/** Returns machine profile metadata for the given post flavor. */
export function getMachineProfile(id: CamPostFlavor): CamMachineProfile {
  return CAM_MACHINE_PROFILES[id];
}
