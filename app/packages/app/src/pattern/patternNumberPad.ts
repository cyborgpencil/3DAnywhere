import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import {
  MAX_LINEAR_PATTERN_COUNT,
  type PatternDraft,
} from '../../../features/pattern/src/manifest';

export const PATTERN_COUNT_KEY = 'pattern-count';
export const PATTERN_DISTANCE_KEY = 'pattern-distance';
export const PATTERN_COUNT2_KEY = 'pattern-count2';
export const PATTERN_DISTANCE2_KEY = 'pattern-distance2';
export const PATTERN_ANGLE_KEY = 'pattern-angle';

const ALL_PATTERN_KEYS = new Set<string>([
  PATTERN_COUNT_KEY,
  PATTERN_DISTANCE_KEY,
  PATTERN_COUNT2_KEY,
  PATTERN_DISTANCE2_KEY,
  PATTERN_ANGLE_KEY,
]);

export function isPatternPadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !ALL_PATTERN_KEYS.has(padState.fieldKey)) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

function getPatternPadSpec(
  key: string,
  draft: PatternDraft,
  units: UnitSettings,
): NumberPadFieldSpec | null {
  if (key === PATTERN_COUNT_KEY || key === PATTERN_COUNT2_KEY) {
    return {
      key,
      label: key === PATTERN_COUNT2_KEY ? 'Count 2' : 'Count',
      unit: '',
      precision: 0,
      min: 2,
      max: MAX_LINEAR_PATTERN_COUNT,
      allowNegative: false,
      initialValue: key === PATTERN_COUNT2_KEY ? draft.count2 : draft.count,
    };
  }
  if (key === PATTERN_DISTANCE_KEY || key === PATTERN_DISTANCE2_KEY) {
    const isDir2 = key === PATTERN_DISTANCE2_KEY;
    const mode = isDir2 ? draft.distanceMode2 : draft.distanceMode;
    const mm = isDir2 ? draft.distance2Mm : draft.distanceMm;
    return {
      key,
      label: isDir2
        ? mode === 'total'
          ? 'Total 2'
          : 'Space 2'
        : mode === 'total'
          ? 'Total'
          : 'Spacing',
      unit: units.displayUnit,
      precision: units.precision,
      allowNegative: false,
      initialValue: mmToDisplay(mm, units.displayUnit),
    };
  }
  if (key === PATTERN_ANGLE_KEY) {
    return {
      key,
      label: draft.angleMode === 'spacing' ? 'Step angle' : 'Total angle',
      unit: '°',
      precision: 1,
      min: 0.1,
      max: 360,
      allowNegative: false,
      initialValue: draft.totalAngleDeg,
    };
  }
  return null;
}

function applyPatternPadValue(
  key: string,
  value: number,
  units: UnitSettings,
  updateDraft: (patch: Partial<PatternDraft>) => void,
): void {
  if (key === PATTERN_COUNT_KEY) {
    const count = Math.round(value);
    if (count >= 2 && count <= MAX_LINEAR_PATTERN_COUNT) updateDraft({ count });
    return;
  }
  if (key === PATTERN_COUNT2_KEY) {
    const count2 = Math.round(value);
    if (count2 >= 2 && count2 <= MAX_LINEAR_PATTERN_COUNT) updateDraft({ count2 });
    return;
  }
  if (key === PATTERN_DISTANCE_KEY || key === PATTERN_DISTANCE2_KEY) {
    const mm = displayToMm(value, units.displayUnit);
    if (mm > 0)
      updateDraft(key === PATTERN_DISTANCE2_KEY ? { distance2Mm: mm } : { distanceMm: mm });
    return;
  }
  if (key === PATTERN_ANGLE_KEY && Number.isFinite(value) && value > 0 && value <= 360) {
    updateDraft({ totalAngleDeg: value });
  }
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
    getFieldKeys: () => [
      PATTERN_COUNT_KEY,
      PATTERN_DISTANCE_KEY,
      PATTERN_COUNT2_KEY,
      PATTERN_DISTANCE2_KEY,
      PATTERN_ANGLE_KEY,
    ],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      return draft ? getPatternPadSpec(key, draft, deps.getUnits()) : null;
    },
    applyValue: (key: string, value: number) => {
      applyPatternPadValue(key, value, deps.getUnits(), deps.updateDraft);
    },
  };
}
