import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const REVOLVE_ANGLE_KEY = 'revolve-angle';
export const REVOLVE_ANGLE2_KEY = 'revolve-angle2';

export function isRevolvePadInvalid(padState: NumberPadState | null): boolean {
  if (
    padState === null ||
    (padState.fieldKey !== REVOLVE_ANGLE_KEY && padState.fieldKey !== REVOLVE_ANGLE2_KEY)
  ) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

export function createRevolveNumberPadBridge(deps: {
  readonly isOpen: () => boolean;
  readonly getDraft: () => RevolveDraft | null;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () =>
      deps.getDraft()?.angleMode === 'two-sides'
        ? [REVOLVE_ANGLE_KEY, REVOLVE_ANGLE2_KEY]
        : [REVOLVE_ANGLE_KEY],
    getSpec: (key: string): NumberPadFieldSpec | null => {
      const draft = deps.getDraft();
      if (!draft) return null;
      if (key === REVOLVE_ANGLE_KEY) {
        return {
          key,
          label: 'Angle',
          unit: '°',
          precision: 0.01,
          allowNegative: false,
          min: draft.angleMode === 'two-sides' ? 0 : 0.01,
          max: 360,
          initialValue: draft.angleMode === 'full' ? 360 : draft.angleDeg,
        };
      }
      if (key === REVOLVE_ANGLE2_KEY && draft.angleMode === 'two-sides') {
        return {
          key,
          label: 'Angle 2',
          unit: '°',
          precision: 0.01,
          allowNegative: false,
          min: 0,
          max: 360,
          initialValue: draft.angle2Deg,
        };
      }
      return null;
    },
    applyValue: (key: string, value: number) => {
      const draft = deps.getDraft();
      if (!draft) return;
      if (key === REVOLVE_ANGLE_KEY) {
        if (draft.angleMode === 'full' && value < 360 - 1e-6) {
          deps.updateDraft({ angleMode: 'one-side', angleDeg: value });
        } else {
          deps.updateDraft({ angleDeg: value });
        }
      } else if (key === REVOLVE_ANGLE2_KEY) {
        deps.updateDraft({ angle2Deg: Math.max(0, value) });
      }
    },
  };
}
