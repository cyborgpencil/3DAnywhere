import type { ParamSchema } from '@3da/core';

export const RECT_PARAMS: ParamSchema = [
  { key: 'width', label: 'Width', kind: 'length', defaultValue: 0, min: 0 },
  { key: 'height', label: 'Height', kind: 'length', defaultValue: 0, min: 0 },
  { key: 'startX', label: 'Start X', kind: 'length', defaultValue: 0 },
  { key: 'startY', label: 'Start Y', kind: 'length', defaultValue: 0 },
  {
    key: 'type',
    label: 'Type',
    kind: 'enum',
    defaultValue: '2-point-corner',
    options: [
      { value: '2-point-corner', label: '2-point corner' },
      { value: 'center', label: 'Center' },
    ],
  },
];

export type RectTypeOption = '2-point-corner' | 'center';
