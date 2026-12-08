import type { ParamSchema } from '@3da/core';

export const CIRCLE_PARAMS: ParamSchema = [
  { key: 'diameter', label: 'Diameter', kind: 'length', defaultValue: 0, min: 0 },
  { key: 'centerX', label: 'Center X', kind: 'length', defaultValue: 0 },
  { key: 'centerY', label: 'Center Y', kind: 'length', defaultValue: 0 },
  {
    key: 'type',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'center-diameter',
    options: [
      { value: 'center-diameter', label: 'Center + diameter' },
      { value: '2-point', label: '2-point' },
      { value: '3-point', label: '3-point' },
    ],
  },
];

export type CircleTypeOption = 'center-diameter' | '2-point' | '3-point';
