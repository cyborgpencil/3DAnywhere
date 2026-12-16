import type { ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { BEARING_608_DEFAULTS } from './bearingDims';
import {
  BEARING_DIM_FIELD_KEYS,
  BEARING_SIZE_IDS,
  BEARING_SIZE_PRESETS,
  bearingPresetValues,
  isStandardBearingSize,
} from './bearingPresets';

/** Updates shield default when toggling `mode` between Print-in-Place (OFF) and Replica (ON). */
export function applyBearingModeDefaults(
  prev: ParametricValues,
  nextMode: string,
): ParametricValues {
  const isReplica = nextMode === 'replica';
  return {
    ...prev,
    mode: isReplica ? 'replica' : 'print-in-place',
    shields: isReplica,
  };
}

/** Updates fields cleanly on mode toggle, metric size preset switch, or manual dimension edit. */
export function applyBearingFieldChange(
  prev: ParametricValues,
  key: string,
  val: number | string | boolean,
): ParametricValues {
  if (key === 'mode' && typeof val === 'string') {
    return applyBearingModeDefaults(prev, val);
  }
  if (key === 'sizePreset' && typeof val === 'string') {
    if (isStandardBearingSize(val)) {
      return { ...prev, ...bearingPresetValues(val) };
    }
    return { ...prev, sizePreset: 'custom' };
  }
  if (BEARING_DIM_FIELD_KEYS.has(key)) {
    return { ...prev, [key]: val, sizePreset: 'custom' };
  }
  return { ...prev, [key]: val };
}

export const BEARING_DEFINITION: ParametricObjectDefinition = {
  id: 'bearing',
  name: 'Parametric Ball Bearing',
  category: 'Bearings & Gears',
  description:
    'Deep-groove metric ball bearings (623, 624, 625, 626, 688, 608, 6000, 6001, 6200, 6201 + custom size) built as separate print-in-place or true-size bodies with tunable Ease gap.',
  bodyCountEstimate: 9,
  builtin: true,
  generator: 'bearing',
  fields: [
    {
      key: 'sizePreset',
      label: 'Bearing size',
      kind: 'choice',
      section: 'Bearing Size & Type',
      defaultValue: '608',
      options: [
        ...BEARING_SIZE_IDS.map((id) => ({ value: id, label: BEARING_SIZE_PRESETS[id].label })),
        { value: 'custom', label: 'Custom size (manual dimensions)' },
      ],
      helpText:
        'Standard ISO/DIN metric ball bearings (623..6201); editing any dimension below switches automatically to Custom.',
    },
    {
      key: 'mode',
      label: 'Build mode',
      kind: 'choice',
      section: 'Print-in-Place & Clearances',
      defaultValue: 'print-in-place',
      options: [
        { value: 'print-in-place', label: 'Print in place (clearances)' },
        { value: 'replica', label: 'Replica (true ball size)' },
      ],
      helpText:
        'Print in place shrinks the balls by the Ease gap and defaults shields off; Replica builds true 3.969 mm balls and defaults ZZ shields on.',
    },
    {
      key: 'easeGap',
      label: 'Ease gap (mm/side)',
      kind: 'length',
      section: 'Print-in-Place & Clearances',
      defaultValue: BEARING_608_DEFAULTS.easeGap,
      min: 0.15,
      max: 0.4,
      step: 0.01,
      slider: true,
      helpText:
        'Stiff (0.15 mm) to Easy (0.40 mm) running clearance per side between balls, raceway grooves, shields, and cage.',
    },
    {
      key: 'engraveGap',
      label: 'Engrave ease gap on outer rim',
      kind: 'boolean',
      section: 'Print-in-Place & Clearances',
      defaultValue: false,
      helpText:
        'Debosses the ease gap number (for example 0.25) 0.35 mm deep on the outer ring rim.',
    },
    {
      key: 'shields',
      label: 'ZZ shields (top & bottom)',
      kind: 'boolean',
      section: 'Components',
      defaultValue: false,
      helpText:
        'Adds separate top and bottom annular shield rings clearing the inner/outer shoulders.',
    },
    {
      key: 'cage',
      label: 'Ball retainer cage',
      kind: 'boolean',
      section: 'Components',
      defaultValue: false,
      helpText:
        'Adds an optional crowned one-piece ball retainer ring (OFF by default for print in place).',
    },
    {
      key: 'bore',
      label: 'Bore diameter (mm)',
      kind: 'length',
      section: 'Bearing Dimensions',
      defaultValue: BEARING_608_DEFAULTS.bore,
      min: 2,
      max: 50,
      step: 0.5,
      helpText: 'Inner shaft bore diameter (8 mm on standard 608).',
    },
    {
      key: 'outerDia',
      label: 'Outer diameter (mm)',
      kind: 'length',
      section: 'Bearing Dimensions',
      defaultValue: BEARING_608_DEFAULTS.outerDia,
      min: 8,
      max: 100,
      step: 0.5,
      helpText: 'Outer bearing diameter (22 mm on standard 608).',
    },
    {
      key: 'width',
      label: 'Bearing width (mm)',
      kind: 'length',
      section: 'Bearing Dimensions',
      defaultValue: BEARING_608_DEFAULTS.width,
      min: 3,
      max: 30,
      step: 0.5,
      helpText: 'Axial bearing width (7 mm on standard 608).',
    },
    {
      key: 'ballCount',
      label: 'Ball count',
      kind: 'integer',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.ballCount,
      min: 4,
      max: 20,
      step: 1,
      helpText: 'Number of steel-size balls around the pitch circle (7 on 608).',
    },
    {
      key: 'ballDia',
      label: 'Ball diameter (mm)',
      kind: 'length',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.ballDia,
      min: 1.2,
      max: 12,
      step: 0.05,
      helpText: 'Nominal ball diameter (3.969 mm / 5/32 in on 608).',
    },
    {
      key: 'pitchDia',
      label: 'Pitch circle dia (mm)',
      kind: 'length',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.pitchDia,
      min: 5,
      max: 75,
      step: 0.1,
      helpText: 'Centerline diameter through all ball centers (14.7 mm on 608).',
    },
    {
      key: 'innerShoulderDia',
      label: 'Inner shoulder dia (mm)',
      kind: 'length',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.innerShoulderDia,
      min: 4,
      max: 70,
      step: 0.1,
      helpText: 'Inner ring shoulder diameter flanking the raceway groove (11.8 mm on 608).',
    },
    {
      key: 'outerShoulderDia',
      label: 'Outer shoulder dia (mm)',
      kind: 'length',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.outerShoulderDia,
      min: 6,
      max: 90,
      step: 0.1,
      helpText: 'Outer ring shoulder diameter flanking the raceway groove (17.6 mm on 608).',
    },
    {
      key: 'edgeChamfer',
      label: 'Edge chamfer (mm)',
      kind: 'length',
      section: 'Raceway & Balls',
      defaultValue: BEARING_608_DEFAULTS.edgeChamfer,
      min: 0.1,
      max: 0.8,
      step: 0.05,
      helpText: '45 deg chamfer on ring and gap-adjacent bottom edges (0.3 mm default).',
    },
  ],
  presets: [
    {
      id: 'bearing-608-pip',
      label: '608 Print-in-Place (0.25)',
      values: {
        ...bearingPresetValues('608'),
        mode: 'print-in-place',
        easeGap: 0.25,
        engraveGap: false,
        shields: false,
        cage: false,
      },
    },
    {
      id: 'bearing-608-easy',
      label: '608 Easy / Loose (0.35)',
      values: {
        ...bearingPresetValues('608'),
        mode: 'print-in-place',
        easeGap: 0.35,
        engraveGap: true,
        shields: false,
        cage: false,
      },
    },
    {
      id: 'bearing-608-replica',
      label: '608 Replica (ZZ)',
      values: {
        ...bearingPresetValues('608'),
        mode: 'replica',
        easeGap: 0.25,
        engraveGap: false,
        shields: true,
        cage: true,
      },
    },
    {
      id: 'bearing-623-pip',
      label: '623 Mini (3x10x4)',
      values: {
        ...bearingPresetValues('623'),
        mode: 'print-in-place',
        easeGap: 0.25,
        engraveGap: false,
        shields: false,
        cage: false,
      },
    },
    {
      id: 'bearing-688-pip',
      label: '688 Thin (8x16x5)',
      values: {
        ...bearingPresetValues('688'),
        mode: 'print-in-place',
        easeGap: 0.25,
        engraveGap: false,
        shields: false,
        cage: false,
      },
    },
    {
      id: 'bearing-6000-pip',
      label: '6000 (10x26x8)',
      values: {
        ...bearingPresetValues('6000'),
        mode: 'print-in-place',
        easeGap: 0.25,
        engraveGap: false,
        shields: false,
        cage: false,
      },
    },
    {
      id: 'bearing-6201-pip',
      label: '6201 (12x32x10)',
      values: {
        ...bearingPresetValues('6201'),
        mode: 'print-in-place',
        easeGap: 0.25,
        engraveGap: false,
        shields: false,
        cage: false,
      },
    },
  ],
};
