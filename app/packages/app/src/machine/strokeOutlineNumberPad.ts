import { displayToMm, mmToDisplay, type NodeId, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type {
  StrokeCapStyle,
  StrokeJoinStyle,
  StrokeLayerTarget,
  StrokeOriginalMode,
} from '../../../features/svg-outputs/src/index';

export const STROKE_OUTLINE_WIDTH_KEY = 'stroke-outline-width';
export const STROKE_MIN_WIDTH_MM = 0.05;

export type StrokeOutlineDraft = {
  readonly sketchId: NodeId;
  readonly pickedChainIds: readonly string[];
  readonly widthMm: number;
  readonly join: StrokeJoinStyle;
  readonly caps: StrokeCapStyle;
  readonly original: StrokeOriginalMode;
  readonly putOn: StrokeLayerTarget;
};

export function isStrokeOutlinePadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || padState.fieldKey !== STROKE_OUTLINE_WIDTH_KEY) return false;
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createStrokeOutlineNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => StrokeOutlineDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<StrokeOutlineDraft>) => void;
}): {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
} {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => [STROKE_OUTLINE_WIDTH_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || key !== STROKE_OUTLINE_WIDTH_KEY) return null;
      const units = deps.getUnits();
      return {
        key,
        label: 'Width',
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: false,
        min: mmToDisplay(STROKE_MIN_WIDTH_MM, units.displayUnit),
        initialValue: mmToDisplay(draft.widthMm, units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      if (key !== STROKE_OUTLINE_WIDTH_KEY) return;
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      deps.updateDraft({ widthMm: Math.max(STROKE_MIN_WIDTH_MM, mm) });
    },
  };
}
