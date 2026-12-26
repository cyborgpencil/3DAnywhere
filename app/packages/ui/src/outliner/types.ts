import type { NodeId } from '@3da/core';

export type OutlinerFilter = 'all' | 'bodies' | 'sketches' | 'construct' | 'hidden';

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
    | 'assembly'
    | 'component'
    | 'folder'
    | 'body'
    | 'parametric'
    | 'sketch'
    | 'plane'
    | 'axis'
    | 'point'
    | 'image'
    | 'scan'
    | 'draw-layer'
    | 'svg-document'
    | 'blueprint';
  readonly role?: 'images' | '2d' | 'blueprints' | undefined;
  readonly depth: number;
  readonly visible: boolean;
  readonly ownVisible?: boolean | undefined;
  readonly hiddenByParent?: boolean | undefined;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly hasChildren?: boolean | undefined;
  readonly collapsed?: boolean | undefined;
  readonly isCombo?: boolean | undefined;
  readonly parametricInstanceId?: NodeId | undefined;
  readonly booleanFeatureId?: NodeId | undefined;
  readonly sourceFeatureId?: NodeId | undefined;
  readonly editableFeatureId?: NodeId | undefined;
  readonly canMoveUp?: boolean | undefined;
  readonly canMoveDown?: boolean | undefined;
  readonly canDuplicate: boolean;
  readonly canDelete: boolean;
  readonly canReparent: boolean;
  readonly canEditConstruct?: boolean | undefined;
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
  /** Press-and-hold (mouse about 500 ms, touch long-press) runs this instead of opening the row menu. */
  readonly onHold?: (() => void) | undefined;
  readonly menuActions?: readonly OutlinerMenuAction[] | undefined;
  readonly extraMenuActions?: readonly OutlinerMenuAction[] | undefined;
};
