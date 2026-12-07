import type { ParamSchema } from '@3da/core';

export type MirrorPickStep = 'shapes' | 'axis';
export type MirrorAxisKind = 'line' | 'x' | 'y';
export type MirrorYesNoOption = 'yes' | 'no';
export type MirrorKindOption = 'sketch' | 'construction';

export const MIRROR_PARAMS: ParamSchema = [
  {
    key: 'pickStep',
    label: 'Pick',
    kind: 'enum',
    defaultValue: 'shapes',
    options: [
      { value: 'shapes', label: 'Shapes' },
      { value: 'axis', label: 'Mirror line' },
    ],
  },
  {
    key: 'axisKind',
    label: 'Axis',
    kind: 'enum',
    defaultValue: 'line',
    options: [
      { value: 'line', label: 'Line' },
      { value: 'x', label: 'X axis' },
      { value: 'y', label: 'Y axis' },
    ],
  },
  {
    key: 'keepOriginal',
    label: 'Keep original',
    kind: 'enum',
    defaultValue: 'yes',
    options: [
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ],
  },
  {
    key: 'keepSymmetric',
    label: 'Keep symmetric',
    kind: 'enum',
    defaultValue: 'yes',
    options: [
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ],
  },
  {
    key: 'kind',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'sketch',
    options: [
      { value: 'sketch', label: 'Sketch' },
      { value: 'construction', label: 'Construction' },
    ],
  },
];
