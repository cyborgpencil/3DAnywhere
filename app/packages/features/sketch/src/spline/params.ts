import type { ParamSchema, SplineCurveMode } from '@3da/core';

export type SplineKindOption = 'sketch' | 'construction';
export type SplineClosedOption = 'off' | 'on';
export type SplineCurvatureOption = 'hide' | 'show';
export type { SplineCurveMode };

export const SPLINE_PARAMS: ParamSchema = [
  { key: 'pointX', label: 'Point X', kind: 'length', defaultValue: 0 },
  { key: 'pointY', label: 'Point Y', kind: 'length', defaultValue: 0 },
  {
    key: 'curveMode',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'through',
    options: [
      { value: 'through', label: 'Through points' },
      { value: 'control', label: 'Control points' },
    ],
  },
  {
    key: 'closed',
    label: 'Closed',
    kind: 'enum',
    defaultValue: 'off',
    options: [
      { value: 'off', label: 'Off' },
      { value: 'on', label: 'On' },
    ],
  },
  {
    key: 'curvature',
    label: 'Curvature',
    kind: 'enum',
    defaultValue: 'hide',
    options: [
      { value: 'hide', label: 'Hide' },
      { value: 'show', label: 'Show' },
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
