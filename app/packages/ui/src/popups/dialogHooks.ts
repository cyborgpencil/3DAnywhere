import { useEffect, type KeyboardEvent, type RefObject } from 'react';
import { mapKeyboardKeyToPadKey, type NumberPadKey } from '../numberpad';

/** Maps hardware keyboard input inside a dialog numeric field to NumberPad actions. */
export function handleDialogFieldKeyDown(
  e: KeyboardEvent<HTMLInputElement>,
  onPadKey: (key: NumberPadKey) => void,
  onPadNext: () => void,
  onPadDone: () => void,
): void {
  const mapped = mapKeyboardKeyToPadKey(e.key);
  if (mapped) {
    e.preventDefault();
    e.stopPropagation();
    onPadKey(mapped);
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    e.stopPropagation();
    onPadNext();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    onPadDone();
  }
}

/** Moves focus into a newly opened dialog and restores focus on close. */
export function useDialogAutoFocus(dialogRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return undefined;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.contains(prev)) {
      el.focus({ preventScroll: true });
    }
    return () => {
      if (prev && prev.isConnected) {
        const active = document.activeElement;
        if (active === null || active === document.body || el.contains(active)) {
          prev.focus({ preventScroll: true });
        }
      }
    };
  }, [dialogRef]);
}

/** Handles Enter on a dialog container while letting focused buttons activate natively. */
export function handleDialogContainerKeyDown(
  e: KeyboardEvent<HTMLElement>,
  applyDisabled: boolean,
  onApply: () => void,
): void {
  if (e.key !== 'Enter') {
    return;
  }
  if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) {
    // Let focused buttons (Cancel, fields, segments) activate without triggering window session.apply.
    e.stopPropagation();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if (!applyDisabled) {
    onApply();
  }
}
