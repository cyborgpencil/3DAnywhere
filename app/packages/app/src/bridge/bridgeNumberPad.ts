import { displayToMm, mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { BridgeDraft, BridgeFieldKey } from '../../../features/bridge-tool/src/index';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const BRIDGE_WIDTH_KEY: BridgeFieldKey = 'bridge-width';
export const BRIDGE_THICKNESS_KEY: BridgeFieldKey = 'bridge-thickness';
export const BRIDGE_DIAMETER_KEY: BridgeFieldKey = 'bridge-diameter';
export const BRIDGE_ROTATE_KEY: BridgeFieldKey = 'bridge-rotate';

export function isBridgeFieldKey(key: string): key is BridgeFieldKey {
  return (
    key === BRIDGE_WIDTH_KEY ||
    key === BRIDGE_THICKNESS_KEY ||
    key === BRIDGE_DIAMETER_KEY ||
    key === BRIDGE_ROTATE_KEY
  );
}

export function isBridgePadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isBridgeFieldKey(padState.fieldKey)) return false;
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

function keysForDraft(draft: BridgeDraft | null): string[] {
  if (!draft) return [];
  if (draft.profileKind === 'rect')
    return [BRIDGE_WIDTH_KEY, BRIDGE_THICKNESS_KEY, BRIDGE_ROTATE_KEY];
  if (draft.profileKind === 'round') return [BRIDGE_DIAMETER_KEY, BRIDGE_ROTATE_KEY];
  return [BRIDGE_ROTATE_KEY];
}

export function createBridgeNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => BridgeDraft | null;
  readonly getUnits: () => UnitSettings;
  readonly updateDraft: (patch: Partial<BridgeDraft>) => void;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => keysForDraft(deps.getDraft()),
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft || !isBridgeFieldKey(key)) return null;
      const units = deps.getUnits();
      if (key === BRIDGE_ROTATE_KEY) {
        return {
          key,
          label: 'Rotate',
          unit: '°',
          precision: 0.1,
          allowNegative: true,
          min: -360,
          max: 360,
          initialValue: draft.rotationDeg,
        };
      }
      const mm =
        key === BRIDGE_WIDTH_KEY
          ? draft.widthMm
          : key === BRIDGE_THICKNESS_KEY
            ? draft.thicknessMm
            : draft.diameterMm;
      return {
        key,
        label:
          key === BRIDGE_WIDTH_KEY
            ? 'Width'
            : key === BRIDGE_THICKNESS_KEY
              ? 'Thickness'
              : 'Diameter',
        unit: units.displayUnit,
        precision: units.precision,
        allowNegative: false,
        min: mmToDisplay(0.1, units.displayUnit),
        max: mmToDisplay(1000, units.displayUnit),
        initialValue: mmToDisplay(mm, units.displayUnit),
      };
    },
    applyValue: (key: string, value: number) => {
      const units = deps.getUnits();
      if (key === BRIDGE_ROTATE_KEY) {
        deps.updateDraft({ rotationDeg: Math.max(-360, Math.min(360, value)) });
        return;
      }
      const mm = Math.max(0.1, Math.min(1000, displayToMm(value, units.displayUnit)));
      if (key === BRIDGE_WIDTH_KEY) deps.updateDraft({ widthMm: mm });
      else if (key === BRIDGE_THICKNESS_KEY) deps.updateDraft({ thicknessMm: mm });
      else if (key === BRIDGE_DIAMETER_KEY) deps.updateDraft({ diameterMm: mm });
    },
  };
}
