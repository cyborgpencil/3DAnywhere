import {
  IDENTITY_SCALE,
  clampScaleFactor,
  displayToMm,
  mmToDisplay,
  type UnitSettings,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { GizmoMode } from '@3da/render';
import { parseNumberPadValue, type NumberPadFieldSpec, type NumberPadState } from '@3da/ui';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export const MOVE_X_KEY = 'move-x';
export const MOVE_Y_KEY = 'move-y';
export const MOVE_Z_KEY = 'move-z';
export const MOVE_RX_KEY = 'move-rx';
export const MOVE_RY_KEY = 'move-ry';
export const MOVE_RZ_KEY = 'move-rz';
export const MOVE_SX_KEY = 'move-sx';
export const MOVE_SY_KEY = 'move-sy';
export const MOVE_SZ_KEY = 'move-sz';

export const MOVE_FIELD_KEYS = [MOVE_X_KEY, MOVE_Y_KEY, MOVE_Z_KEY] as const;
export const MOVE_ONLY_ROT_KEYS = [MOVE_RX_KEY, MOVE_RY_KEY, MOVE_RZ_KEY] as const;
export const MOVE_SCALE_FIELD_KEYS = [MOVE_SX_KEY, MOVE_SY_KEY, MOVE_SZ_KEY] as const;
export const MOVE_ROT_FIELD_KEYS = [
  MOVE_X_KEY,
  MOVE_Y_KEY,
  MOVE_Z_KEY,
  MOVE_RX_KEY,
  MOVE_RY_KEY,
  MOVE_RZ_KEY,
] as const;

export function isMoveRotationKey(key: string | null | undefined): boolean {
  return key === MOVE_RX_KEY || key === MOVE_RY_KEY || key === MOVE_RZ_KEY;
}

export function isMoveScaleKey(key: string | null | undefined): boolean {
  return key === MOVE_SX_KEY || key === MOVE_SY_KEY || key === MOVE_SZ_KEY;
}

export function isMoveFieldKey(key: string | null | undefined): boolean {
  return (
    key === MOVE_X_KEY ||
    key === MOVE_Y_KEY ||
    key === MOVE_Z_KEY ||
    isMoveRotationKey(key) ||
    isMoveScaleKey(key)
  );
}

export function isMovePadInvalid(padState: NumberPadState | null): boolean {
  if (padState === null || !isMoveFieldKey(padState.fieldKey)) {
    return false;
  }
  return parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
}

type MovePadDeps = {
  readonly isOpen: () => boolean;
  readonly getMode?: () => GizmoMode;
  readonly getDeltaMm: () => Vec3Mm;
  readonly getUnits: () => UnitSettings;
  readonly updateDeltaMm: (patch: Partial<Vec3Mm>) => void;
  readonly hasRotation?: () => boolean;
  readonly getRotationDeg?: () => Vec3;
  readonly updateRotationDeg?: (patch: Partial<Vec3>) => void;
  readonly getScale?: () => Vec3;
  readonly updateScale?: (patch: Partial<Vec3>) => void;
};

function buildMoveFieldSpec(deps: MovePadDeps, key: string): NumberPadFieldSpec | null {
  if (!deps.isOpen() || !isMoveFieldKey(key)) return null;
  if (isMoveScaleKey(key)) {
    const sc = deps.getScale?.() ?? IDENTITY_SCALE;
    const axis = key === MOVE_SX_KEY ? 'x' : key === MOVE_SY_KEY ? 'y' : 'z';
    return {
      key,
      label: `S${axis}`,
      unit: '×',
      precision: 0.01,
      min: 0.05,
      max: 100,
      allowNegative: false,
      initialValue: sc[axis],
    };
  }
  if (isMoveRotationKey(key)) {
    const rot = deps.getRotationDeg?.() ?? { x: 0, y: 0, z: 0 };
    const axis = key === MOVE_RX_KEY ? 'x' : key === MOVE_RY_KEY ? 'y' : 'z';
    return {
      key,
      label: `R${axis}`,
      unit: '°',
      precision: 0.1,
      allowNegative: true,
      initialValue: rot[axis],
    };
  }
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
}

export function createMoveNumberPadBridge(deps: MovePadDeps): CustomNumberPadBridge {
  return {
    isActive: deps.isOpen,
    getFieldKeys: () => {
      const mode = deps.getMode?.();
      if (mode === 'rotate') return MOVE_ONLY_ROT_KEYS;
      if (mode === 'scale') return MOVE_SCALE_FIELD_KEYS;
      if (mode === 'move') return MOVE_FIELD_KEYS;
      return deps.hasRotation?.() ? MOVE_ROT_FIELD_KEYS : MOVE_FIELD_KEYS;
    },
    getSpec: (key) => buildMoveFieldSpec(deps, key),
    applyValue: (key: string, value: number) => {
      if (isMoveScaleKey(key)) {
        const axis = key === MOVE_SX_KEY ? 'x' : key === MOVE_SY_KEY ? 'y' : 'z';
        deps.updateScale?.({ [axis]: clampScaleFactor(value) });
        return;
      }
      if (isMoveRotationKey(key)) {
        const axis = key === MOVE_RX_KEY ? 'x' : key === MOVE_RY_KEY ? 'y' : 'z';
        deps.updateRotationDeg?.({ [axis]: value });
        return;
      }
      const mm = displayToMm(value, deps.getUnits().displayUnit);
      if (key === MOVE_X_KEY) deps.updateDeltaMm({ x: mm });
      else if (key === MOVE_Y_KEY) deps.updateDeltaMm({ y: mm });
      else if (key === MOVE_Z_KEY) deps.updateDeltaMm({ z: mm });
    },
  };
}
