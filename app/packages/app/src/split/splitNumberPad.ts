import {
  SPLIT_TILT_MAX_DEG,
  clampSplitTiltDeg,
  displayToMm,
  mmToDisplay,
  type UnitSettings,
} from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { SplitDraft } from '../../../features/split/src/manifest';

export const SPLIT_OFFSET_KEY = 'split-offset';
export const SPLIT_TILT_U_KEY = 'split-tilt-u';
export const SPLIT_TILT_V_KEY = 'split-tilt-v';

export function isSplitPadFieldKey(key: string): boolean {
  return key === SPLIT_OFFSET_KEY || key === SPLIT_TILT_U_KEY || key === SPLIT_TILT_V_KEY;
}

export function isSplitPadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isSplitPadFieldKey(padState.fieldKey)) {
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
  const hasPlaneControls = (): boolean => {
    const draft = deps.getDraft();
    return draft !== null && (draft.toolKind === 'plane' || draft.toolKind === 'face');
  };
  return {
    isActive: () => deps.isOpen() && hasPlaneControls(),
    getFieldKeys: () =>
      hasPlaneControls() ? [SPLIT_OFFSET_KEY, SPLIT_TILT_U_KEY, SPLIT_TILT_V_KEY] : [],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || !hasPlaneControls()) return null;
      const units = deps.getUnits();
      if (key === SPLIT_OFFSET_KEY) {
        return {
          key,
          label: 'Offset',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: true,
          initialValue: mmToDisplay(draft.offsetMm, units.displayUnit),
        };
      }
      if (key === SPLIT_TILT_U_KEY || key === SPLIT_TILT_V_KEY) {
        return {
          key,
          label: key === SPLIT_TILT_U_KEY ? 'Tilt U' : 'Tilt V',
          unit: '°',
          precision: 0.1,
          allowNegative: true,
          min: -SPLIT_TILT_MAX_DEG,
          max: SPLIT_TILT_MAX_DEG,
          initialValue: key === SPLIT_TILT_U_KEY ? draft.tiltUDeg : draft.tiltVDeg,
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      if (key === SPLIT_OFFSET_KEY) {
        deps.updateDraft({ offsetMm: displayToMm(value, deps.getUnits().displayUnit) });
      } else if (key === SPLIT_TILT_U_KEY) {
        deps.updateDraft({ tiltUDeg: clampSplitTiltDeg(Math.round(value * 10) / 10) });
      } else if (key === SPLIT_TILT_V_KEY) {
        deps.updateDraft({ tiltVDeg: clampSplitTiltDeg(Math.round(value * 10) / 10) });
      }
    },
  };
}
