import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const HOLD_MS = 450;
const HOLD_SLOP_PX = 8;

/** Checks whether a React pointer event came from a mouse (allowed inside ui/src/shell). */
export function isMousePointerEvent(e: ReactPointerEvent<HTMLElement>): boolean {
  return e.pointerType === 'mouse';
}

/** Detects a 450 ms touch or stylus long-press with <= 8 px travel, ignoring clicks on excluded targets. */
export function useTouchLongPress(
  onLongPress: (coords: { readonly x: number; readonly y: number }) => void,
  isIgnoredTarget?: (target: EventTarget | null) => boolean,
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
      if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || isIgnoredTarget?.(e.target)) {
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
      }, HOLD_MS);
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
