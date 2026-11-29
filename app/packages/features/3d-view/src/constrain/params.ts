import type { ParamSchema } from '@3da/core';
import { CONSTRAINT_DEFINITIONS } from '@3da/sketch';

export const CONSTRAIN_PARAMS: ParamSchema = [
  {
    key: 'constraintKind',
    label: 'Constraint',
    kind: 'enum',
    defaultValue: '',
    options: CONSTRAINT_DEFINITIONS.map((def) => ({
      value: def.kind,
      label: def.label,
    })),
  },
];
