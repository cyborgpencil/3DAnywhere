import type { Feature } from '@3da/core';

export type FeaturePopupRect = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

export type FeaturePopupSide = 'right' | 'above';

export type FeatureActionPopupTarget =
  | {
      readonly kind: 'feature';
      readonly feature: Feature;
      readonly statusMessage?: string | undefined;
      readonly hasBody?: boolean | undefined;
      readonly bodyVisible?: boolean | undefined;
    }
  | {
      readonly kind: 'parametric';
      readonly instanceId: string;
      readonly name: string;
      readonly opCount: number;
      readonly visible?: boolean | undefined;
    };

export type FeatureActionPopupProps = {
  readonly target: FeatureActionPopupTarget | null;
  readonly anchorRect: FeaturePopupRect | null;
  readonly preferredSide: FeaturePopupSide;
  readonly coarse?: boolean | undefined;
  readonly onEdit: () => void;
  readonly onRename: (nextName: string) => void;
  readonly onToggleSuppress?: (() => void) | undefined;
  readonly onToggleVisible?: (() => void) | undefined;
  readonly onRollbackAfter?: (() => void) | undefined;
  readonly onDelete: () => void;
  readonly onClose: () => void;
};
