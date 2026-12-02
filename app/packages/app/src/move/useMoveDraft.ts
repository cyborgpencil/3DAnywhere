import { useCallback, useMemo, useRef, useState } from 'react';
import { displayToMm, mmToDisplay, type Vec3Mm } from '@3da/core';
import type { NumberPadFieldSpec } from '@3da/ui';
import { planeToWorldDelta, sketchPlane } from '../../../features/move/src/index';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';

export type MoveDraft = { readonly x: number; readonly y: number; readonly z: number };
export const ZERO_DRAFT: MoveDraft = { x: 0, y: 0, z: 0 };

type AxisKey = 'move-x' | 'move-y' | 'move-z';
const AXIS_OF: Readonly<Record<AxisKey, keyof MoveDraft>> = {
  'move-x': 'x',
  'move-y': 'y',
  'move-z': 'z',
};
const LABEL_OF: Readonly<Record<AxisKey, string>> = {
  'move-x': 'X',
  'move-y': 'Y',
  'move-z': 'Z',
};

export function isMoveAxisKey(key: string): key is AxisKey {
  return key === 'move-x' || key === 'move-y' || key === 'move-z';
}

/** The typed distance as a world vector: sketch-plane X / Y inside a sketch, X / Y / Z outside. */
export function draftToWorldDelta(runtime: AppRuntime, draft: MoveDraft): Vec3Mm {
  const doc = runtime.store.getDocument();
  const plane = doc.activeSketchId === null ? null : sketchPlane(doc, doc.activeSketchId);
  return plane === null ? draft : planeToWorldDelta(plane, { x: draft.x, y: draft.y });
}

export function isZeroDraft(draft: MoveDraft, inSketch: boolean): boolean {
  return draft.x === 0 && draft.y === 0 && (inSketch || draft.z === 0);
}

/** The typed X / Y / Z (mm) plus the NumberPad bridge that edits it by field key. */
export function useMoveDraft(runtime: AppRuntime, isOpen: () => boolean, inSketch: () => boolean) {
  const [draft, setDraftState] = useState<MoveDraft>(ZERO_DRAFT);
  const draftRef = useRef<MoveDraft>(ZERO_DRAFT);
  const setDraft = useCallback((next: MoveDraft) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);
  const bridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: isOpen,
      getFieldKeys: () => (inSketch() ? ['move-x', 'move-y'] : ['move-x', 'move-y', 'move-z']),
      getSpec: (key: string): NumberPadFieldSpec | null => {
        if (!isMoveAxisKey(key)) return null;
        const units = runtime.store.getDocument().units;
        return {
          key,
          label: LABEL_OF[key],
          unit: units.displayUnit,
          precision: units.precision,
          allowNegative: true,
          initialValue: mmToDisplay(draftRef.current[AXIS_OF[key]], units.displayUnit),
        };
      },
      applyValue: (key: string, value: number) => {
        if (!isMoveAxisKey(key)) return;
        const mm = displayToMm(value, runtime.store.getDocument().units.displayUnit);
        setDraft({ ...draftRef.current, [AXIS_OF[key]]: mm });
      },
    }),
    [inSketch, isOpen, runtime, setDraft],
  );
  return { draft, draftRef, setDraft, bridge };
}
