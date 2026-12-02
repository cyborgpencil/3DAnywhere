import { displayToMm, mmToDisplay, type UnitSettings, type Vec3Mm } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const MOVE_X_KEY = 'move-x';
export const MOVE_Y_KEY = 'move-y';
export const MOVE_Z_KEY = 'move-z';

export const MOVE_FIELD_KEYS = [MOVE_X_KEY, MOVE_Y_KEY, MOVE_Z_KEY] as const;

export function isMoveFieldKey(key: string | null | undefined): boolean {
  return key === MOVE_X_KEY || key === MOVE_Y_KEY || key === MOVE_Z_KEY;
}

export function isMovePadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isMoveFieldKey(padState.fieldKey)) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createMoveNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDeltaMm: () => Vec3Mm;
  readonly getUnits: () => UnitSettings;
  readonly updateDeltaMm: (patch: Partial<Vec3Mm>) => void;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => MOVE_FIELD_KEYS,
    getSpec: (key: string): NumberPadFieldSpec | null => {
      if (!deps.isOpen() || !isMoveFieldKey(key)) return null;
      const delta = deps.getDeltaMm();
      const units = deps.getUnits();
      const axis = key === MOVE_X_KEY ? 'x' : key === MOVE_Y_KEY ? 'y' : 'z';
      return {
        key,
        label: axis.toUpperCase(),
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: true,
        initialValue: mmToDisplay(delta[axis], units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      if (key === MOVE_X_KEY) deps.updateDeltaMm({ x: mm });
      else if (key === MOVE_Y_KEY) deps.updateDeltaMm({ y: mm });
      else if (key === MOVE_Z_KEY) deps.updateDeltaMm({ z: mm });
    },
  };
}
