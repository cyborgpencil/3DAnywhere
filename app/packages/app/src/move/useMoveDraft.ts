import { useCallback, useMemo, useRef, useState } from 'react';
import { displayToMm, mmToDisplay, type Vec3 } from '@3da/core';
import type { NumberPadFieldSpec } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export type MoveDraft = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx?: number | undefined;
  readonly ry?: number | undefined;
  readonly rz?: number | undefined;
};
export const ZERO_DRAFT: MoveDraft = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };

type AxisKey = 'move-x' | 'move-y' | 'move-z' | 'move-rx' | 'move-ry' | 'move-rz';
const AXIS_OF: Readonly<Record<AxisKey, 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz'>> = {
  'move-x': 'x',
  'move-y': 'y',
  'move-z': 'z',
  'move-rx': 'rx',
  'move-ry': 'ry',
  'move-rz': 'rz',
};
const LABEL_OF: Readonly<Record<AxisKey, string>> = {
  'move-x': 'X',
  'move-y': 'Y',
  'move-z': 'Z',
  'move-rx': 'Rx',
  'move-ry': 'Ry',
  'move-rz': 'Rz',
};

export function isMoveAxisKey(key: string): key is AxisKey {
  return (
    key === 'move-x' ||
    key === 'move-y' ||
    key === 'move-z' ||
    key === 'move-rx' ||
    key === 'move-ry' ||
    key === 'move-rz'
  );
}

export function draftRotationDeg(draft: MoveDraft): Vec3 {
  return { x: draft.rx ?? 0, y: draft.ry ?? 0, z: draft.rz ?? 0 };
}

export function isZeroDraft(draft: MoveDraft, inSketch: boolean, rotEnabled = false): boolean {
  const linearZero = draft.x === 0 && draft.y === 0 && (inSketch || draft.z === 0);
  if (!rotEnabled) return linearZero;
  return linearZero && (draft.rx ?? 0) === 0 && (draft.ry ?? 0) === 0 && (draft.rz ?? 0) === 0;
}

/** The typed X / Y / Z (mm) and optional Rx / Ry / Rz (deg) plus the NumberPad bridge. */
export function useMoveDraft(
  runtime: AppRuntime,
  isOpen: () => boolean,
  inSketchOrZLocked: () => boolean,
  hasRotation: () => boolean = () => false,
) {
  const [draft, setDraftState] = useState<MoveDraft>(ZERO_DRAFT);
  const draftRef = useRef<MoveDraft>(ZERO_DRAFT);
  const setDraft = useCallback((next: MoveDraft) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);
  const bridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: isOpen,
      getFieldKeys: () => {
        const linear = inSketchOrZLocked() ? ['move-x', 'move-y'] : ['move-x', 'move-y', 'move-z'];
        return hasRotation()
          ? [...linear, ...(inSketchOrZLocked() ? ['move-rz'] : ['move-rx', 'move-ry', 'move-rz'])]
          : linear;
      },
      getSpec: (key: string): NumberPadFieldSpec | null => {
        if (!isMoveAxisKey(key)) return null;
        if (key === 'move-rx' || key === 'move-ry' || key === 'move-rz') {
          return {
            key,
            label: LABEL_OF[key],
            unit: '°',
            precision: 0.1,
            allowNegative: true,
            initialValue: draftRef.current[AXIS_OF[key]] ?? 0,
          };
        }
        const units = runtime.store.getDocument().units;
        return {
          key,
          label: LABEL_OF[key],
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: true,
          initialValue: mmToDisplay(draftRef.current[AXIS_OF[key]] ?? 0, units.displayUnit),
        };
      },
      applyValue: (key: string, value: number) => {
        if (!isMoveAxisKey(key)) return;
        if (key === 'move-rx' || key === 'move-ry' || key === 'move-rz') {
          setDraft({ ...draftRef.current, [AXIS_OF[key]]: value });
          return;
        }
        const mm = displayToMm(value, runtime.store.getDocument().units.displayUnit);
        setDraft({ ...draftRef.current, [AXIS_OF[key]]: mm });
      },
    }),
    [hasRotation, inSketchOrZLocked, isOpen, runtime, setDraft],
  );
  return { draft, draftRef, setDraft, bridge };
}
