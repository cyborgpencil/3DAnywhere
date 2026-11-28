import type { ParamSchema } from '@3da/core';

export const NODE_PARAMS: ParamSchema = [
  { key: 'x', label: 'X', kind: 'length', defaultValue: 0 },
  { key: 'y', label: 'Y', kind: 'length', defaultValue: 0 },
  {
    key: 'type',
    label: 'Type',
    kind: 'enum',
    defaultValue: 'sketch',
    options: [
      { value: 'sketch', label: 'Sketch node' },
      { value: 'construction', label: 'Construction' },
    ],
  },
];

export type NodeTypeOption = 'sketch' | 'construction';
