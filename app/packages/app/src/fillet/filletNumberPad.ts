import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { FilletDraft, FilletFieldKey } from '../../../features/fillet/src/types';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const FILLET_RADIUS_KEY: FilletFieldKey = 'fillet-radius';
export const FILLET_DISTANCE_KEY: FilletFieldKey = 'fillet-distance';
export const FILLET_DISTANCE2_KEY: FilletFieldKey = 'fillet-distance2';
export const FILLET_ANGLE_KEY: FilletFieldKey = 'fillet-angle';

export function isFilletFieldKey(key: string): key is FilletFieldKey {
  return (
    key === FILLET_RADIUS_KEY ||
    key === FILLET_DISTANCE_KEY ||
    key === FILLET_DISTANCE2_KEY ||
    key === FILLET_ANGLE_KEY
  );
}

export function isFilletPadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isFilletFieldKey(padState.fieldKey)) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

function fieldKeysForDraft(draft: FilletDraft | null): string[] {
  if (!draft) return [];
  if (draft.mode === 'fillet') return [FILLET_RADIUS_KEY];
  if (draft.chamferType === 'two-distances') return [FILLET_DISTANCE_KEY, FILLET_DISTANCE2_KEY];
  if (draft.chamferType === 'distance-angle') return [FILLET_DISTANCE_KEY, FILLET_ANGLE_KEY];
  return [FILLET_DISTANCE_KEY];
}

export function createFilletNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => FilletDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<FilletDraft>) => void;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => fieldKeysForDraft(deps.getDraft()),
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || !isFilletFieldKey(key)) return null;
      const units = deps.getUnits();
      if (key === FILLET_ANGLE_KEY) {
        return {
          key,
          label: 'Angle',
          unit: '°',
          precision: 0.1,
          allowNegative: false,
          min: 1,
          max: 89,
          initialValue: draft.angleDeg,
        };
      }
      const mm =
        key === FILLET_RADIUS_KEY
          ? draft.radiusMm
          : key === FILLET_DISTANCE2_KEY
            ? draft.distance2Mm
            : draft.distanceMm;
      const label =
        key === FILLET_RADIUS_KEY
          ? 'Radius'
          : key === FILLET_DISTANCE2_KEY
            ? 'Distance 2'
            : draft.chamferType === 'two-distances'
              ? 'Distance 1'
              : 'Distance';
      return {
        key,
        label,
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: false,
        min: mmToDisplay(0.01, units.displayUnit),
        initialValue: mmToDisplay(mm, units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      if (key === FILLET_ANGLE_KEY) {
        deps.updateDraft({ angleDeg: value });
        return;
      }
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      if (key === FILLET_RADIUS_KEY) {
        deps.updateDraft({ radiusMm: mm });
      } else if (key === FILLET_DISTANCE_KEY) {
        deps.updateDraft({ distanceMm: mm });
      } else if (key === FILLET_DISTANCE2_KEY) {
        deps.updateDraft({ distance2Mm: mm });
      }
    },
  };
}
