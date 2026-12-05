import { displayToMm, mmToDisplay, type NodeId, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { HatchLayerTarget, HatchOutlineMode } from '../../../features/svg-outputs/src/index';

export const HATCH_SPACING_KEY = 'hatch-spacing';
export const HATCH_ANGLE_KEY = 'hatch-angle';
export const HATCH_MIN_SPACING_MM = 0.1;

export type HatchDraft = {
  readonly sketchId: NodeId;
  readonly pickedRegionIds: readonly NodeId[];
  readonly spacingMm: number;
  readonly angleDeg: number;
  readonly crossHatch: boolean;
  readonly outline: HatchOutlineMode;
  readonly putOn: HatchLayerTarget;
};

export function isHatchPadInvalid(padState: NumberPadState | null): boolean {
  if (
    padState === null ||
    (padState.fieldKey !== HATCH_SPACING_KEY && padState.fieldKey !== HATCH_ANGLE_KEY)
  ) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createHatchNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => HatchDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<HatchDraft>) => void;
}): {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
} {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => [HATCH_SPACING_KEY, HATCH_ANGLE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft) return null;
      const units = deps.getUnits();
      if (key === HATCH_SPACING_KEY) {
        return {
          key,
          label: 'Spacing',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: false,
          min: mmToDisplay(HATCH_MIN_SPACING_MM, units.displayUnit),
          initialValue: mmToDisplay(draft.spacingMm, units.displayUnit),
        };
      }
      if (key === HATCH_ANGLE_KEY) {
        return {
          key,
          label: 'Angle',
          unit: '°',
          precision: 0.01,
          allowNegative: true,
          min: -360,
          max: 360,
          initialValue: draft.angleDeg,
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      if (key === HATCH_SPACING_KEY) {
        const mm = displayToMm(value, deps.getUnits().displayUnit);
        deps.updateDraft({ spacingMm: Math.max(HATCH_MIN_SPACING_MM, mm) });
      } else if (key === HATCH_ANGLE_KEY) {
        deps.updateDraft({ angleDeg: value });
      }
    },
  };
}
