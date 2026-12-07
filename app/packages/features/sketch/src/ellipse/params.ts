import type { ParamSchema } from '@3da/core';

export type EllipseModeOption = 'center-axes' | 'corner-box';
export type EllipseKindOption = 'sketch' | 'construction';

export const ELLIPSE_PARAMS: ParamSchema = [
  { key: 'major', label: 'Major (full)', kind: 'length', defaultValue: 60 },
  { key: 'minor', label: 'Minor (full)', kind: 'length', defaultValue: 32 },
  { key: 'angle', label: 'Angle', kind: 'angle', defaultValue: 0 },
  { key: 'centerX', label: 'Center X', kind: 'length', defaultValue: 0 },
  { key: 'centerY', label: 'Center Y', kind: 'length', defaultValue: 0 },
  {
    key: 'mode',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'center-axes',
    options: [
      { value: 'center-axes', label: 'Center + axes' },
      { value: 'corner-box', label: 'Corner box' },
    ],
  },
  {
    key: 'kind',
    label: 'Kind',
    kind: 'enum',
    defaultValue: 'sketch',
    options: [
      { value: 'sketch', label: 'Sketch' },
      { value: 'construction', label: 'Construction' },
    ],
  },
];
