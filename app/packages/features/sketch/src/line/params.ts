import type { ParamSchema } from '@3da/core';

export const LINE_PARAMS: ParamSchema = [
  { key: 'length', label: 'Length', kind: 'length', defaultValue: 0, min: 0 },
  { key: 'angle', label: 'Angle', kind: 'angle', defaultValue: 0 },
  { key: 'startX', label: 'Start X', kind: 'length', defaultValue: 0 },
  { key: 'startY', label: 'Start Y', kind: 'length', defaultValue: 0 },
  {
    key: 'type',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'sketch',
    options: [
      { value: 'sketch', label: 'Sketch line' },
      { value: 'construction', label: 'Construction' },
    ],
  },
];

export type LineTypeOption = 'sketch' | 'construction';
