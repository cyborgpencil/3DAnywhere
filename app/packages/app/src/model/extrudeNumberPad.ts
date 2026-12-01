import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const EXTRUDE_DISTANCE_KEY = 'extrude-distance';
export const EXTRUDE_THICKNESS_KEY = 'extrude-thickness';

export function isExtrudePadInvalid(padState: NumberPadState | null): boolean {
  if (
    padState === null ||
    (padState.fieldKey !== EXTRUDE_DISTANCE_KEY && padState.fieldKey !== EXTRUDE_THICKNESS_KEY)
  ) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createExtrudeNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => ExtrudeDraft | null;
  readonly isOpenSketch: () => boolean;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () =>
      deps.isOpenSketch() ? [EXTRUDE_DISTANCE_KEY, EXTRUDE_THICKNESS_KEY] : [EXTRUDE_DISTANCE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft) return null;
      const units = deps.getUnits();
      if (key === EXTRUDE_DISTANCE_KEY) {
        return {
          key,
          label: 'Depth',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: false,
          min: mmToDisplay(0.01, units.displayUnit),
          initialValue: mmToDisplay(draft.distanceMm, units.displayUnit),
        };
      }
      if (key === EXTRUDE_THICKNESS_KEY && deps.isOpenSketch()) {
        return {
          key,
          label: 'Thickness',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: false,
          min: 0,
          initialValue: mmToDisplay(draft.thicknessMm ?? 0, units.displayUnit),
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      if (key === EXTRUDE_DISTANCE_KEY) {
        deps.updateDraft({ distanceMm: mm });
      } else if (key === EXTRUDE_THICKNESS_KEY) {
        deps.updateDraft({ thicknessMm: Math.max(0, mm) });
      }
    },
  };
}
