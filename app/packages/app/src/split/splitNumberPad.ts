import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { SplitDraft } from '../../../features/split/src/manifest';

export const SPLIT_OFFSET_KEY = 'split-offset';

export function isSplitPadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || padState.fieldKey !== SPLIT_OFFSET_KEY) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createSplitNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => SplitDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<SplitDraft>) => void;
}): {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
} {
  const hasOffsetField = (): boolean => {
    const draft = deps.getDraft();
    return draft !== null && draft.toolKind !== 'body';
  };
  return {
    isActive: () => deps.isOpen() && hasOffsetField(),
    getFieldKeys: () => (hasOffsetField() ? [SPLIT_OFFSET_KEY] : []),
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || draft.toolKind === 'body' || key !== SPLIT_OFFSET_KEY) return null;
      const units = deps.getUnits();
      return {
        key,
        label: 'Offset',
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: true,
        initialValue: mmToDisplay(draft.offsetMm, units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      if (key !== SPLIT_OFFSET_KEY) return;
      deps.updateDraft({ offsetMm: displayToMm(value, deps.getUnits().displayUnit) });
    },
  };
}
