import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { HoleDraft, HoleFieldKey } from '../../../features/hole/src/index';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

const HOLE_FIELD_KEYS: readonly HoleFieldKey[] = [
  'hole-diameter',
  'hole-depth',
  'hole-count',
  'hole-spacing',
  'hole-cb-diameter',
  'hole-cb-depth',
  'hole-cs-diameter',
  'hole-cs-angle',
  'hole-pt-x',
  'hole-pt-y',
  'hole-ref-offset',
  'hole-ref-offset-y',
  'hole-ref2-offset',
];

export function isHoleFieldKey(key: string): key is HoleFieldKey {
  return (HOLE_FIELD_KEYS as readonly string[]).includes(key);
}

export function isHolePadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isHoleFieldKey(padState.fieldKey)) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

function visibleHoleFieldKeys(
  draft: HoleDraft | null,
  selectedPointIndex: number | null,
): HoleFieldKey[] {
  if (!draft) return [];
  const keys: HoleFieldKey[] = ['hole-diameter'];
  if (draft.holeType === 'counterbore') {
    keys.push('hole-cb-diameter', 'hole-cb-depth');
  } else if (draft.holeType === 'countersink') {
    keys.push('hole-cs-diameter', 'hole-cs-angle');
  }
  if (draft.depthMode === 'distance') {
    keys.push('hole-depth');
  }
  keys.push('hole-count');
  if ((draft.holeCount ?? draft.pointsMm.length) >= 2) {
    keys.push('hole-spacing');
  }
  keys.push('hole-ref-offset');
  if (
    draft.reference &&
    !draft.reference2 &&
    draft.reference.kind !== 'edge' &&
    draft.reference.kind !== 'face' &&
    draft.reference.kind !== 'hole-center'
  ) {
    keys.push('hole-ref-offset-y');
  }
  if (draft.reference && draft.reference2) {
    keys.push('hole-ref2-offset');
  }
  if (selectedPointIndex !== null && draft.pointsMm[selectedPointIndex]) {
    keys.push('hole-pt-x', 'hole-pt-y');
  }
  return keys;
}

function pointHoleSpec(
  key: 'hole-pt-x' | 'hole-pt-y',
  draft: HoleDraft,
  selectedPointIndex: number | null,
  units: UnitSettings,
): NumberPadFieldSpec | null {
  const pt = selectedPointIndex !== null ? draft.pointsMm[selectedPointIndex] : undefined;
  if (!pt) return null;
  return {
    key,
    label: key === 'hole-pt-x' ? 'Point X' : 'Point Y',
    unit: units.displayUnit,
    precision: units.precision,
    allowNegative: true,
    initialValue: mmToDisplay(key === 'hole-pt-x' ? pt.x : pt.y, units.displayUnit),
  };
}

function holeOffsetSpec(
  key: 'hole-ref-offset' | 'hole-ref-offset-y' | 'hole-ref2-offset',
  draft: HoleDraft,
  units: UnitSettings,
): NumberPadFieldSpec | null {
  const isY = key === 'hole-ref-offset-y';
  const isRef2 = key === 'hole-ref2-offset';
  if (isY && !draft.reference) return null;
  if (isRef2 && !draft.reference2) return null;
  const mm = isRef2
    ? (draft.reference2OffsetMm ?? 12)
    : isY
      ? (draft.referenceOffsetYMm ?? 0)
      : (draft.referenceOffsetMm ?? 12);
  return {
    key,
    label: isRef2
      ? '2nd Offset'
      : isY
        ? 'Offset Y'
        : draft.reference?.kind === 'edge' ||
            draft.reference?.kind === 'face' ||
            !draft.reference ||
            !draft.reference2
          ? 'Offset'
          : 'Offset X',
    unit: units.displayUnit,
    precision: units.precision,
    allowNegative: true,
    initialValue: mmToDisplay(mm, units.displayUnit),
  };
}

function holeSpecForKey(
  key: string,
  draft: HoleDraft,
  selectedPointIndex: number | null,
  units: UnitSettings,
): NumberPadFieldSpec | null {
  if (key === 'hole-pt-x' || key === 'hole-pt-y') {
    return pointHoleSpec(key, draft, selectedPointIndex, units);
  }
  if (key === 'hole-ref-offset' || key === 'hole-ref-offset-y' || key === 'hole-ref2-offset') {
    return holeOffsetSpec(key, draft, units);
  }
  if (key === 'hole-count') {
    return {
      key,
      label: 'Count',
      unit: '',
      precision: 1,
      allowNegative: false,
      min: 1,
      max: 20,
      initialValue: draft.holeCount ?? Math.max(1, draft.pointsMm.length),
    };
  }
  const minPos = mmToDisplay(0.01, units.displayUnit);
  const lengthSpec = (label: string, mm: number): NumberPadFieldSpec => ({
    key,
    label,
    unit: units.displayUnit,
    precision: units.precision,
    allowNegative: false,
    min: minPos,
    initialValue: mmToDisplay(mm, units.displayUnit),
  });
  switch (key) {
    case 'hole-diameter':
      return lengthSpec('Diameter', draft.diameterMm);
    case 'hole-spacing':
      return lengthSpec('Hole spacing', draft.holeSpacingMm ?? 15);
    case 'hole-depth':
      return lengthSpec('Distance', draft.distanceDepthMm);
    case 'hole-cb-diameter':
      return lengthSpec("C'bore Ø", draft.counterboreDiameterMm);
    case 'hole-cb-depth':
      return lengthSpec("C'bore depth", draft.counterboreDepthMm);
    case 'hole-cs-diameter':
      return lengthSpec("C'sink Ø", draft.countersinkDiameterMm);
    case 'hole-cs-angle':
      return {
        key,
        label: "C'sink angle",
        unit: '°',
        precision: 0.1,
        allowNegative: false,
        min: 1,
        max: 179,
        initialValue: draft.countersinkAngleDeg,
      };
    default:
      return null;
  }
}

/** Builds the NumberPad bridge for the active Hole dialog. */
export function createHoleNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => HoleDraft | null;
  readonly getSelectedPointIndex: () => number | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<HoleDraft>) => void;
  readonly updatePointCoord: (index: number, axis: 'x' | 'y', mm: number) => void;
  readonly updateHoleCount?: ((count: number) => void) | undefined;
  readonly updateHoleSpacing?: ((spacingMm: number) => void) | undefined;
  readonly updateReferenceOffset?: ((offsetMm: number, offsetYMm?: number) => void) | undefined;
  readonly updateReference2Offset?: ((offsetMm: number) => void) | undefined;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => visibleHoleFieldKeys(deps.getDraft(), deps.getSelectedPointIndex()),
    getSpec: (key) => {
      const draft = deps.getDraft();
      return draft
        ? holeSpecForKey(key, draft, deps.getSelectedPointIndex(), deps.getUnits())
        : null;
    },
    applyValue: (key, value) => {
      if (key === 'hole-count') {
        deps.updateHoleCount?.(value);
        return;
      }
      if (key === 'hole-cs-angle') {
        deps.updateDraft({ countersinkAngleDeg: value });
        return;
      }
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      if (key === 'hole-diameter') deps.updateDraft({ diameterMm: mm });
      else if (key === 'hole-spacing') deps.updateHoleSpacing?.(mm);
      else if (key === 'hole-depth') deps.updateDraft({ distanceDepthMm: mm });
      else if (key === 'hole-cb-diameter') deps.updateDraft({ counterboreDiameterMm: mm });
      else if (key === 'hole-cb-depth') deps.updateDraft({ counterboreDepthMm: mm });
      else if (key === 'hole-cs-diameter') deps.updateDraft({ countersinkDiameterMm: mm });
      else if (key === 'hole-pt-x' || key === 'hole-pt-y') {
        const idx = deps.getSelectedPointIndex();
        if (idx !== null) deps.updatePointCoord(idx, key === 'hole-pt-x' ? 'x' : 'y', mm);
      } else if (key === 'hole-ref-offset') {
        deps.updateReferenceOffset?.(mm);
      } else if (key === 'hole-ref-offset-y') {
        const currentOffset = deps.getDraft()?.referenceOffsetMm ?? 10;
        deps.updateReferenceOffset?.(currentOffset, mm);
      } else if (key === 'hole-ref2-offset') {
        deps.updateReference2Offset?.(mm);
      }
    },
  };
}
