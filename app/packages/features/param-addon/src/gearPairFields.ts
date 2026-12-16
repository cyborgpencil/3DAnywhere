import type { ParamFieldSpec, ParametricPreset } from '@3da/core';
import { isHelicalGearType, type GearDims } from './gearInvolute';

export type GearRackDims = {
  readonly rackLength: number;
  readonly rackHeight: number;
  readonly rackMountHoles: boolean;
  readonly rackIncludePinion: boolean;
};

export type GearPairDims = {
  readonly pairEnabled: boolean;
  readonly pairTeeth2: number;
  readonly pairIncludePlate: boolean;
  readonly pairPlateThickness: number;
};

export const GEAR_RACK_DEFAULTS: GearRackDims = {
  rackLength: 60,
  rackHeight: 10,
  rackMountHoles: true,
  rackIncludePinion: false,
};

export const GEAR_PAIR_DEFAULTS: GearPairDims = {
  pairEnabled: false,
  pairTeeth2: 40,
  pairIncludePlate: false,
  pairPlateThickness: 4,
};

function numOrFallback(
  v: Readonly<Record<string, number | string | boolean>>,
  k: string,
  fallback: number,
): number {
  const raw = v[k];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

export function readRackDims(v: Readonly<Record<string, number | string | boolean>>): GearRackDims {
  return {
    rackLength: numOrFallback(v, 'rackLength', GEAR_RACK_DEFAULTS.rackLength),
    rackHeight: numOrFallback(v, 'rackHeight', GEAR_RACK_DEFAULTS.rackHeight),
    rackMountHoles:
      v.rackMountHoles === undefined
        ? GEAR_RACK_DEFAULTS.rackMountHoles
        : Boolean(v.rackMountHoles),
    rackIncludePinion: Boolean(v.rackIncludePinion),
  };
}

export function readPairDims(v: Readonly<Record<string, number | string | boolean>>): GearPairDims {
  return {
    pairEnabled: Boolean(v.pairEnabled),
    pairTeeth2: Math.round(numOrFallback(v, 'pairTeeth2', GEAR_PAIR_DEFAULTS.pairTeeth2)),
    pairIncludePlate: Boolean(v.pairIncludePlate),
    pairPlateThickness: numOrFallback(
      v,
      'pairPlateThickness',
      GEAR_PAIR_DEFAULTS.pairPlateThickness,
    ),
  };
}

export function validateRackDims(dims: GearDims, rack: GearRackDims): string[] {
  const errors: string[] = [];
  const m = dims.module;
  if (m < 0.4 || m > 12) errors.push('Rack module must be between 0.4 and 12 mm.');
  if (dims.faceWidth < 1.5 || dims.faceWidth > 100) errors.push('Face width must be 1.5..100 mm.');
  if (rack.rackLength < 20 || rack.rackLength > 300) {
    errors.push('Rack length must be between 20 and 300 mm.');
  }
  const pitch = Math.PI * m;
  if (rack.rackLength < 2.6 * pitch) {
    errors.push('Rack length must fit at least 2 full ISO teeth.');
  }
  const minHeight = 2.25 * m + 1.5;
  if (rack.rackHeight < minHeight || rack.rackHeight > 80) {
    errors.push(
      `Rack height must be at least ${minHeight.toFixed(1)} mm (2.25 x module + 1.5 mm backing).`,
    );
  }
  if (dims.easeBacklash < 0 || dims.easeBacklash > 0.6 * m) {
    errors.push('Ease backlash must leave positive tooth thickness.');
  }
  if (dims.toothChamfer < 0 || dims.toothChamfer >= Math.min(dims.faceWidth * 0.4, m * 0.7)) {
    errors.push('Tooth edge chamfer must stay under 40% of face width and 0.7 x module.');
  }
  return errors;
}

export function computePairCenterDistance(
  transverseModuleMm: number,
  z1: number,
  z2: number,
  easeBacklash: number,
): { readonly nominalMm: number; readonly centerMm: number } {
  const nominalMm = (transverseModuleMm * (z1 + z2)) / 2;
  return { nominalMm, centerMm: nominalMm + easeBacklash };
}

export function formatPairRatio(z1: number, z2: number): string {
  const ratio = z2 / Math.max(1, z1);
  return `1:${ratio.toFixed(2)}`;
}

export function resolveMateHand(dims: GearDims): 'right' | 'left' {
  if (!isHelicalGearType(dims.gearType)) return dims.helixHand;
  return dims.helixHand === 'right' ? 'left' : 'right';
}

export const GEAR_RACK_FIELDS: readonly ParamFieldSpec[] = [
  {
    key: 'rackLength',
    label: 'Rack length (mm)',
    kind: 'length',
    section: 'Linear Rack',
    defaultValue: GEAR_RACK_DEFAULTS.rackLength,
    min: 20,
    max: 300,
    step: 5,
    showWhen: { key: 'gearType', in: ['rack'] },
    helpText: 'Overall X span of the linear toothed bar (pitch p = pi x m).',
  },
  {
    key: 'rackHeight',
    label: 'Rack height (mm)',
    kind: 'length',
    section: 'Linear Rack',
    defaultValue: GEAR_RACK_DEFAULTS.rackHeight,
    min: 5,
    max: 80,
    step: 0.5,
    showWhen: { key: 'gearType', in: ['rack'] },
    helpText: 'Total Y height from rack mounting base up to the tooth tips.',
  },
  {
    key: 'rackMountHoles',
    label: 'Rack mounting holes',
    kind: 'boolean',
    section: 'Linear Rack',
    defaultValue: GEAR_RACK_DEFAULTS.rackMountHoles,
    showWhen: { key: 'gearType', in: ['rack'] },
    helpText: 'Drills end M3 clearance mounting holes through the backing rail.',
  },
  {
    key: 'rackIncludePinion',
    label: 'Include meshing spur pinion',
    kind: 'boolean',
    section: 'Linear Rack',
    defaultValue: GEAR_RACK_DEFAULTS.rackIncludePinion,
    showWhen: { key: 'gearType', in: ['rack'] },
    helpText: 'Places a matching spur gear engaged along the rack pitch line with ease gap.',
  },
];

export const GEAR_PAIR_FIELDS: readonly ParamFieldSpec[] = [
  {
    key: 'pairEnabled',
    label: 'Mating pair (2 gears)',
    kind: 'boolean',
    section: 'Mating Pair',
    defaultValue: false,
    showWhen: { key: 'gearType', in: ['spur', 'helical', 'herringbone'] },
    helpText:
      'Builds two meshing gears at exact center distance mt (z1 + z2) / 2 + ease and mirrors helix hand.',
  },
  {
    key: 'pairTeeth2',
    label: 'Gear 2 teeth (z2)',
    kind: 'integer',
    section: 'Mating Pair',
    defaultValue: GEAR_PAIR_DEFAULTS.pairTeeth2,
    min: 6,
    max: 120,
    step: 1,
    showWhen: [
      { key: 'gearType', in: ['spur', 'helical', 'herringbone'] },
      { key: 'pairEnabled', in: [true] },
    ],
    helpText: 'Tooth count for the second meshing gear (sets ratio z2/z1 and center distance).',
  },
  {
    key: 'pairIncludePlate',
    label: 'Add shaft mounting plate',
    kind: 'boolean',
    section: 'Mating Pair',
    defaultValue: false,
    showWhen: [
      { key: 'gearType', in: ['spur', 'helical', 'herringbone'] },
      { key: 'pairEnabled', in: [true] },
    ],
    helpText:
      'Adds a test/mounting baseplate beneath both gears with bores spaced centerDistMm apart.',
  },
  {
    key: 'pairPlateThickness',
    label: 'Plate thickness (mm)',
    kind: 'length',
    section: 'Mating Pair',
    defaultValue: GEAR_PAIR_DEFAULTS.pairPlateThickness,
    min: 2,
    max: 20,
    step: 0.5,
    showWhen: [
      { key: 'gearType', in: ['spur', 'helical', 'herringbone'] },
      { key: 'pairEnabled', in: [true] },
      { key: 'pairIncludePlate', in: [true] },
    ],
    helpText: 'Thickness of the shaft spacing plate below the gear pair.',
  },
];

export const GEAR_RACK_PAIR_PRESETS: readonly ParametricPreset[] = [
  {
    id: 'rack-60mm-m15',
    label: 'Rack 60 mm m1.5',
    values: {
      gearType: 'rack',
      sizeMode: 'module',
      module: 1.5,
      pressureAngle: '20',
      faceWidth: 8,
      easeBacklash: 0.15,
      toothChamfer: 0.3,
      rackLength: 60,
      rackHeight: 10,
      rackMountHoles: true,
      rackIncludePinion: false,
      teeth: 20,
      boreType: 'd-flat',
      boreDia: 5,
      dFlatDepth: 0.5,
    },
  },
  {
    id: 'pair-20-40-spur',
    label: '20T:40T Spur Pair',
    values: {
      gearType: 'spur',
      pairEnabled: true,
      pairTeeth2: 40,
      pairIncludePlate: true,
      pairPlateThickness: 4,
      sizeMode: 'module',
      module: 1.5,
      teeth: 20,
      pressureAngle: '20',
      faceWidth: 8,
      profileShift: 0,
      easeBacklash: 0.15,
      toothChamfer: 0.3,
      boreType: 'round',
      boreDia: 5,
      hubEnabled: false,
      lighteningHoles: 0,
    },
  },
  {
    id: 'pair-20-30-helical',
    label: '20T:30T Helical Pair',
    values: {
      gearType: 'helical',
      helixAngle: 20,
      helixHand: 'right',
      pairEnabled: true,
      pairTeeth2: 30,
      pairIncludePlate: false,
      sizeMode: 'module',
      module: 1.5,
      teeth: 20,
      pressureAngle: '20',
      faceWidth: 10,
      profileShift: 0,
      easeBacklash: 0.15,
      toothChamfer: 0.3,
      boreType: 'round',
      boreDia: 5,
      hubEnabled: false,
      lighteningHoles: 0,
    },
  },
];
