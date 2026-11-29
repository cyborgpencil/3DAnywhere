import type { ParamSchema } from '@3da/core';

export type ArcShowOption = 'both' | 'radius' | 'angle';
export type DimensionTypeOption = 'driving' | 'reference';

export const DIMENSION_PARAMS: ParamSchema = [
  { key: 'value', label: 'Value', kind: 'length', defaultValue: 0, min: 0.01 },
  { key: 'radius', label: 'Radius', kind: 'length', defaultValue: 0, min: 0.01 },
  { key: 'sweep', label: 'Sweep', kind: 'angle', defaultValue: 90, min: 1, max: 359 },
  { key: 'precision', label: 'Precision', kind: 'number', defaultValue: 0.01, min: 0.001, max: 1 },
  {
    key: 'arcShow',
    label: 'Show',
    kind: 'enum',
    defaultValue: 'both',
    options: [
      { value: 'both', label: 'Radius + angle' },
      { value: 'radius', label: 'Radius' },
      { value: 'angle', label: 'Angle' },
    ],
  },
  {
    key: 'dimType',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'driving',
    options: [
      { value: 'driving', label: 'Driving (locked)' },
      { value: 'reference', label: 'Reference' },
    ],
  },
];
