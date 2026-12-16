import type { ParamFieldSpec, ParamShowWhen } from '@3da/core';
import { WORM_GEAR_DEFAULTS } from './wormGearMath';

function throatShow(...extra: readonly ParamShowWhen[]): readonly ParamShowWhen[] {
  return [
    { key: 'gearType', in: ['worm'] },
    { key: 'wormType', in: ['single-enveloping'] },
    ...extra,
  ];
}

export const WORM_THROAT_FIELDS: readonly ParamFieldSpec[] = [
  {
    key: 'wheelWrapAngleDeg',
    label: 'Wrap (face) angle (deg)',
    kind: 'length',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelWrapAngleDeg,
    min: 60,
    max: 90,
    step: 5,
    slider: true,
    showWhen: throatShow(),
    helpText: 'Concave throat wrap arc around the cylindrical worm (60 to 90 deg, default 75 deg).',
  },
  {
    key: 'wheelFaceWidthAuto',
    label: 'Auto face width (2m sqrt(q+1))',
    kind: 'boolean',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelFaceWidthAuto,
    showWhen: throatShow(),
    helpText: 'Sizes throated wheel face width automatically from 2 x m x sqrt(q + 1).',
  },
  {
    key: 'wheelThroatFaceWidth',
    label: 'Wheel face width (mm)',
    kind: 'length',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelThroatFaceWidth,
    min: 3,
    max: 60,
    step: 0.5,
    showWhen: throatShow({ key: 'wheelFaceWidthAuto', in: [false] }),
    helpText: 'Manual face width override for the single-enveloping throated wheel.',
  },
  {
    key: 'wheelThroatOverride',
    label: 'Override throat dims (dt / rt / OD)',
    kind: 'boolean',
    section: 'Wheel Geometry',
    defaultValue: false,
    showWhen: throatShow(),
    helpText:
      'Override computed throat diameter dt = d2 + 2m, throat radius rt = d1/2 - m, and OD.',
  },
  {
    key: 'wheelThroatDia',
    label: 'Throat diameter dt (mm)',
    kind: 'length',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelThroatDia,
    min: 10,
    max: 400,
    step: 0.5,
    showWhen: throatShow({ key: 'wheelThroatOverride', in: [true] }),
    helpText: 'Minimum midplane throat outside diameter dt (default d2 + 2m).',
  },
  {
    key: 'wheelThroatRadius',
    label: 'Throat radius rt (mm)',
    kind: 'length',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelThroatRadius,
    min: 1,
    max: 120,
    step: 0.25,
    showWhen: throatShow({ key: 'wheelThroatOverride', in: [true] }),
    helpText: 'Concave throat arc radius rt hugging the worm crest (default d1/2 - m).',
  },
  {
    key: 'wheelOutsideDia',
    label: 'Wheel outside dia (mm)',
    kind: 'length',
    section: 'Wheel Geometry',
    defaultValue: WORM_GEAR_DEFAULTS.wheelOutsideDia,
    min: 12,
    max: 420,
    step: 0.5,
    showWhen: throatShow({ key: 'wheelThroatOverride', in: [true] }),
    helpText: 'Flared outer rim diameter of the throated wheel (default ~dt + m).',
  },
];
