import type { ParamSchema } from '@3da/core';

export const ARC_PARAMS: ParamSchema = [
  { key: 'radius', label: 'Radius', kind: 'length', defaultValue: 0, min: 0 },
  { key: 'sweep', label: 'Sweep', kind: 'angle', defaultValue: 0, min: 0, max: 359 },
  { key: 'startX', label: 'Start X', kind: 'length', defaultValue: 0 },
  { key: 'startY', label: 'Start Y', kind: 'length', defaultValue: 0 },
  {
    key: 'type',
    label: 'Type',
    kind: 'enum',
    defaultValue: '3-point',
    options: [
      { value: '3-point', label: '3-point' },
      { value: 'center', label: 'Center' },
      { value: 'tangent', label: 'Tangent' },
    ],
  },
];

export type ArcTypeOption = '3-point' | 'center' | 'tangent';
