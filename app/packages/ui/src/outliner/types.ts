import type { NodeId } from '@3da/core';

export type OutlinerConstraintRow = {
  readonly id: NodeId;
  readonly label: string;
};

export type OutlinerRow = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: 'assembly' | 'component' | 'folder' | 'body' | 'sketch' | 'plane' | 'axis';
  readonly depth: number;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly canDuplicate: boolean;
  readonly canDelete: boolean;
  readonly canReparent: boolean;
  readonly constraints: readonly OutlinerConstraintRow[];
};
