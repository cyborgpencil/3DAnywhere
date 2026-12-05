import { displayToMm, mmToDisplay, type NodeId, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type {
  OffsetCorners,
  OffsetLayerTarget,
  OffsetOriginalMode,
  OffsetSide,
} from '../../../features/svg-outputs/src/index';

export const OFFSET_DISTANCE_KEY = 'offset-distance';
export const OFFSET_MIN_DISTANCE_MM = 0.01;
export const OFFSET_MAX_DISTANCE_MM = 100;

export type OffsetDraft = {
  readonly sketchId: NodeId;
  readonly pickedRegionIds: readonly NodeId[];
  readonly distanceMm: number;
  readonly side: OffsetSide;
  readonly corners: OffsetCorners;
  readonly original: OffsetOriginalMode;
  readonly putOn: OffsetLayerTarget;
};

export function isOffsetPadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || padState.fieldKey !== OFFSET_DISTANCE_KEY) return false;
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createOffsetNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => OffsetDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<OffsetDraft>) => void;
}): {
  readonly isActive: () => boolean;
  readonly getFieldKeys: () => readonly string[];
  readonly getSpec: (key: string) => NumberPadFieldSpec | null;
  readonly applyValue: (key: string, value: number) => void;
} {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => [OFFSET_DISTANCE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || key !== OFFSET_DISTANCE_KEY) return null;
      const units = deps.getUnits();
      return {
        key,
        label: 'Distance',
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: false,
        min: mmToDisplay(OFFSET_MIN_DISTANCE_MM, units.displayUnit),
        max: mmToDisplay(OFFSET_MAX_DISTANCE_MM, units.displayUnit),
        initialValue: mmToDisplay(draft.distanceMm, units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      if (key !== OFFSET_DISTANCE_KEY) return;
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      deps.updateDraft({
        distanceMm: Math.max(OFFSET_MIN_DISTANCE_MM, Math.min(OFFSET_MAX_DISTANCE_MM, mm)),
      });
    },
  };
}
