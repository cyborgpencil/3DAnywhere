import type { RefObject } from 'react';
import type {
  DisplayUnit,
  NodeId,
  PatternAngleMode,
  PatternArrangement,
  PatternBaseAxis,
  PatternCircularCenterMode,
  PatternDistanceMode,
  PatternResultMode,
  PatternTargetKind,
} from '@3da/core';
import type { NumberPadKey } from '@3da/ui';
import type { PatternCircularPointNormal, PatternCustomDirection } from './manifest';
import type { PatternAxisNodeOption, PatternFeatureOption } from './PatternFeatureSections';
import type { PatternBodyOption } from './PatternPanelSections';

export type PatternPanelProps = {
  readonly targetKind?: PatternTargetKind | undefined;
  readonly arrangement?: PatternArrangement | undefined;
  readonly bodies: readonly PatternBodyOption[];
  readonly bodyId: NodeId;
  readonly features?: readonly PatternFeatureOption[] | undefined;
  readonly featureIds?: readonly NodeId[] | undefined;
  readonly axisOptions?: readonly PatternAxisNodeOption[] | undefined;
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly count: number;
  readonly distanceMode: PatternDistanceMode;
  readonly distanceMm: number;
  readonly axis2?: PatternBaseAxis | undefined;
  readonly flip2?: boolean | undefined;
  readonly customDir2?: PatternCustomDirection | null | undefined;
  readonly count2?: number | undefined;
  readonly distanceMode2?: PatternDistanceMode | undefined;
  readonly distance2Mm?: number | undefined;
  readonly activeDirSlot?: (1 | 2) | undefined;
  readonly circularAxisKind?: ('base' | 'axis-node' | 'point-normal') | undefined;
  readonly circularBaseAxis?: PatternBaseAxis | undefined;
  readonly circularAxisId?: NodeId | undefined;
  readonly circularPointNormal?: PatternCircularPointNormal | null | undefined;
  readonly circularCenterMode?: PatternCircularCenterMode | undefined;
  readonly circularFlip?: boolean | undefined;
  readonly angleMode?: PatternAngleMode | undefined;
  readonly totalAngleDeg?: number | undefined;
  readonly result: PatternResultMode;
  readonly totalSpanMm: number;
  readonly totalSpan2Mm?: number | undefined;
  readonly warningMessage: string | null;
  readonly errorMessage: string | null;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly editing?: boolean | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onTargetKind?: ((kind: PatternTargetKind) => void) | undefined;
  readonly onArrangement?: ((arr: PatternArrangement) => void) | undefined;
  readonly onToggleFeature?: ((featureId: NodeId) => void) | undefined;
  readonly onSelectBody: (bodyId: NodeId) => void;
  readonly onAxis: (axis: PatternBaseAxis) => void;
  readonly onClearCustomDir: () => void;
  readonly onFlip: () => void;
  readonly onDistanceMode: (mode: PatternDistanceMode) => void;
  readonly onActiveDirSlot?: ((slot: 1 | 2) => void) | undefined;
  readonly onAxis2?: ((axis: PatternBaseAxis) => void) | undefined;
  readonly onClearCustomDir2?: (() => void) | undefined;
  readonly onFlip2?: (() => void) | undefined;
  readonly onDistanceMode2?: ((mode: PatternDistanceMode) => void) | undefined;
  readonly onCircularBaseAxis?: ((axis: PatternBaseAxis) => void) | undefined;
  readonly onCircularAxisNode?: ((id: NodeId) => void) | undefined;
  readonly onClearCircularPointNormal?: (() => void) | undefined;
  readonly onCircularCenterMode?: ((mode: PatternCircularCenterMode) => void) | undefined;
  readonly onCircularFlip?: (() => void) | undefined;
  readonly onAngleMode?: ((mode: PatternAngleMode) => void) | undefined;
  readonly onResult: (result: PatternResultMode) => void;
  readonly onOpenField: (
    key:
      | 'pattern-count'
      | 'pattern-distance'
      | 'pattern-count2'
      | 'pattern-distance2'
      | 'pattern-angle',
  ) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

export type CommonNumPadHandlers = {
  readonly isEditing: boolean;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible: boolean;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly applyDisabled: boolean;
  readonly onApply: () => void;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};
