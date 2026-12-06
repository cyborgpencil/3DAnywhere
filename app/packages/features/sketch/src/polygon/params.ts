import type { ParamSchema } from '@3da/core';
import { POLYGON_DEFAULT_SIDES, POLYGON_MAX_SIDES, POLYGON_MIN_SIDES } from '@3da/sketch';

export type PolygonKindOption = 'sketch' | 'construction';

export const POLYGON_PARAMS: ParamSchema = [
  { key: 'radius', label: 'Radius', kind: 'length', defaultValue: 0, min: 0.01 },
  {
    key: 'sides',
    label: 'Sides',
    kind: 'number',
    defaultValue: POLYGON_DEFAULT_SIDES,
    min: POLYGON_MIN_SIDES,
    max: POLYGON_MAX_SIDES,
  },
  { key: 'centerX', label: 'Center X', kind: 'length', defaultValue: 0 },
  { key: 'centerY', label: 'Center Y', kind: 'length', defaultValue: 0 },
  {
    key: 'fit',
    label: 'Fit',
    kind: 'enum',
    defaultValue: 'inscribed',
    options: [
      { value: 'inscribed', label: 'Inscribed' },
      { value: 'circumscribed', label: 'Circumscribed' },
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
