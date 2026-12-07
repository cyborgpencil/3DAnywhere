import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import {
  MAX_LINEAR_PATTERN_COUNT,
  type PatternDraft,
} from '../../../features/pattern/src/manifest';

export const PATTERN_COUNT_KEY = 'pattern-count';
export const PATTERN_DISTANCE_KEY = 'pattern-distance';

export function isPatternPadInvalid(padState: NumberPadState | null): boolean {
  if (
    padState === null ||
    (padState.fieldKey !== PATTERN_COUNT_KEY && padState.fieldKey !== PATTERN_DISTANCE_KEY)
  ) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createPatternNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => PatternDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<PatternDraft>) => void;
}): {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
} {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => [PATTERN_COUNT_KEY, PATTERN_DISTANCE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft) return null;
      if (key === PATTERN_COUNT_KEY) {
        return {
          key,
          label: 'Count',
          unit: '',
          precision: 0,
          min: 2,
          max: MAX_LINEAR_PATTERN_COUNT,
          allowNegative: false,
          initialValue: draft.count,
        };
      }
      if (key === PATTERN_DISTANCE_KEY) {
        const units = deps.getUnits();
        return {
          key,
          label: draft.distanceMode === 'total' ? 'Total' : 'Spacing',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: false,
          initialValue: mmToDisplay(draft.distanceMm, units.displayUnit),
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      if (key === PATTERN_COUNT_KEY) {
        const count = Math.round(value);
        if (count >= 2 && count <= MAX_LINEAR_PATTERN_COUNT) {
          deps.updateDraft({ count });
        }
        return;
      }
      if (key === PATTERN_DISTANCE_KEY) {
        const mm = displayToMm(value, deps.getUnits().displayUnit);
        if (mm > 0) deps.updateDraft({ distanceMm: mm });
      }
    },
  };
}
