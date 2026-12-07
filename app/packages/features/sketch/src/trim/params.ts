import type { ParamSchema } from '@3da/core';
import type { TrimCleanUp, TrimMode } from '@3da/sketch';

export type TrimRemoveOption = 'one-piece' | 'drag-across';

export type { TrimCleanUp, TrimMode };

export const TRIM_PARAMS: ParamSchema = [
  {
    key: 'mode',
    label: 'Mode',
    kind: 'enum',
    defaultValue: 'trim',
    options: [
      { value: 'trim', label: 'Trim' },
      { value: 'extend', label: 'Extend' },
    ],
  },
  {
    key: 'remove',
    label: 'Remove',
    kind: 'enum',
    defaultValue: 'one-piece',
    options: [
      { value: 'one-piece', label: 'One piece' },
      { value: 'drag-across', label: 'Drag across' },
    ],
  },
  {
    key: 'cleanUp',
    label: 'Clean up',
    kind: 'enum',
    defaultValue: 'merge-nodes',
    options: [
      { value: 'merge-nodes', label: 'Merge nodes' },
      { value: 'keep-nodes', label: 'Keep nodes' },
    ],
  },
];
