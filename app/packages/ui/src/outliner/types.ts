import type { NodeId } from '@3da/core';

export type OutlinerConstraintRow = {
  readonly id: NodeId;
  readonly label: string;
};

export type OutlinerMenuAction = {
  readonly key: string;
  readonly label: string;
  readonly testId: string;
  readonly disabled?: boolean | undefined;
  readonly danger?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly run: () => void;
};

export type OutlinerRow = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind:
    'assembly' | 'component' | 'folder' | 'body' | 'sketch' | 'plane' | 'axis' | 'point' | 'image';
  readonly role?: 'images' | undefined;
  readonly depth: number;
  readonly visible: boolean;
  readonly ownVisible?: boolean | undefined;
  readonly hiddenByParent?: boolean | undefined;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly canDuplicate: boolean;
  readonly canDelete: boolean;
  readonly canReparent: boolean;
  readonly isActiveComponent?: boolean | undefined;
  readonly moveTargets?: readonly { readonly id: NodeId; readonly name: string }[] | undefined;
  readonly constraints: readonly OutlinerConstraintRow[];
  /** Other-mode object state: `auto-hidden` (eye off) or `ghosted` (eye on, drawn faint). */
  readonly modeTag?: 'auto-hidden' | 'ghosted' | null | undefined;
  readonly colorDotHex?: string | undefined;
  readonly thumbnailUrl?: string | undefined;
  readonly statusTag?: { readonly text: string; readonly tone: 'warn' | 'muted' } | undefined;
  readonly extraButton?:
    | {
        readonly label: string;
        readonly testId: string;
        readonly onClick: () => void;
      }
    | undefined;
  readonly menuActions?: readonly OutlinerMenuAction[] | undefined;
};
