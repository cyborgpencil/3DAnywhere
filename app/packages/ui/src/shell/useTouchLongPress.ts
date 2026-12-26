import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const HOLD_MS = 450;
const HOLD_SLOP_PX = 8;

/** Checks whether a React pointer event came from a mouse (allowed inside ui/src/shell). */
export function isMousePointerEvent(e: ReactPointerEvent<HTMLElement>): boolean {
  return e.pointerType === 'mouse';
}

export type LongPressOptions = {
  /** Pointer types that arm the hold (default touch and pen). */
  readonly pointerTypes?: readonly string[] | undefined;
  /** Hold time in ms (default 450). */
  readonly holdMs?: number | undefined;
};

/** Press-and-hold for Outliner rows with a hold action: mouse, touch and pen, about 500 ms. */
export const ROW_HOLD_OPTIONS: LongPressOptions = {
  pointerTypes: ['mouse', 'touch', 'pen'],
  holdMs: 500,
};

/** Detects a 450 ms touch or stylus long-press with <= 8 px travel, ignoring clicks on excluded targets. */
export function useTouchLongPress(
  onLongPress: (coords: { readonly x: number; readonly y: number }) => void,
  isIgnoredTarget?: (target: EventTarget | null) => boolean,
  options?: LongPressOptions,
) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ readonly x: number; readonly y: number; readonly id: number } | null>(
    null,
  );
  const firedRef = useRef(false);

  const clearTimer = (): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  };

  useEffect(() => clearTimer, []);

  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>): void => {
      const armed = options?.pointerTypes ?? ['touch', 'pen'];
      if (!armed.includes(e.pointerType) || isIgnoredTarget?.(e.target)) {
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) {
        return;
      }
      clearTimer();
      firedRef.current = false;
      const coords = { x: e.clientX, y: e.clientY };
      startRef.current = { ...coords, id: e.pointerId };
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startRef.current = null;
        firedRef.current = true;
        onLongPress(coords);
      }, options?.holdMs ?? HOLD_MS);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>): void => {
      const start = startRef.current;
      if (!start || e.pointerId !== start.id) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > HOLD_SLOP_PX) {
        clearTimer();
      }
    },
    onPointerEnd: clearTimer,
    consumeFiredClick: (): boolean => {
      if (!firedRef.current) return false;
      firedRef.current = false;
      return true;
    },
  };
}
