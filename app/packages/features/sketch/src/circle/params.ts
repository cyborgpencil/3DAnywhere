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
    options: [{ value: 'center-diameter', label: 'Center + diameter' }],
  },
];
