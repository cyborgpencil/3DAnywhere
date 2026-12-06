import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const PLACE_IMAGE_OFFSET_KEY = 'place-image-offset';
export const SCALE_IMAGE_DISTANCE_KEY = 'scale-image-distance';

const PLACE_OFFSET_LIMIT_MM = 10_000;
const SCALE_DIST_MIN_MM = 0.01;
const SCALE_DIST_MAX_MM = 100_000;

export function isProjectImagePadInvalid(padState: NumberPadState | null): boolean {
  if (!padState) return false;
  if (
    padState.fieldKey !== PLACE_IMAGE_OFFSET_KEY &&
    padState.fieldKey !== SCALE_IMAGE_DISTANCE_KEY
  ) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createProjectImageNumberPadBridge(deps: {
  readonly isPlaceOpen: () => boolean;
  readonly isScaleOpen: () => boolean;
  readonly getOffsetMm: () => number;
  readonly getScaleDistanceMm: () => number;
  readonly getUnits: () => UnitSettings;
  readonly setOffsetMm: (mm: number) => void;
  readonly setScaleDistanceMm: (mm: number) => void;
}): CustomNumberPadBridge {
  return {
    isActive: () => deps.isPlaceOpen() || deps.isScaleOpen(),
    getFieldKeys: () =>
      deps.isPlaceOpen() ? [PLACE_IMAGE_OFFSET_KEY] : [SCALE_IMAGE_DISTANCE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const units = deps.getUnits();
      if (key === PLACE_IMAGE_OFFSET_KEY && deps.isPlaceOpen()) {
        return {
          key,
          label: 'Offset',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: true,
          min: mmToDisplay(-PLACE_OFFSET_LIMIT_MM, units.displayUnit),
          max: mmToDisplay(PLACE_OFFSET_LIMIT_MM, units.displayUnit),
          initialValue: mmToDisplay(deps.getOffsetMm(), units.displayUnit),
        };
      }
      if (key === SCALE_IMAGE_DISTANCE_KEY && deps.isScaleOpen()) {
        return {
          key,
          label: 'Distance',
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: false,
          min: mmToDisplay(SCALE_DIST_MIN_MM, units.displayUnit),
          max: mmToDisplay(SCALE_DIST_MAX_MM, units.displayUnit),
          initialValue: mmToDisplay(deps.getScaleDistanceMm(), units.displayUnit),
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      const units = deps.getUnits();
      const mm = displayToMm(value, units.displayUnit);
      if (key === PLACE_IMAGE_OFFSET_KEY && deps.isPlaceOpen()) {
        deps.setOffsetMm(Math.max(-PLACE_OFFSET_LIMIT_MM, Math.min(PLACE_OFFSET_LIMIT_MM, mm)));
      } else if (key === SCALE_IMAGE_DISTANCE_KEY && deps.isScaleOpen()) {
        deps.setScaleDistanceMm(Math.max(SCALE_DIST_MIN_MM, Math.min(SCALE_DIST_MAX_MM, mm)));
      }
    },
  };
}
