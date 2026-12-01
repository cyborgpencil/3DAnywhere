import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { mapKeyboardKeyToPadKey, type NumberPadKey } from '../numberpad';

/** Walks the DOM subtree (without querySelector) to collect tabbable elements in visual order. */
export function collectFocusableElements(root: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  const visit = (node: Element): void => {
    for (const child of Array.from(node.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.hasAttribute('disabled') || child.getAttribute('aria-hidden') === 'true') {
        continue;
      }
      const tag = child.tagName;
      const tabAttr = child.getAttribute('tabindex');
      const isNativeFocusable =
        tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      const hasTabIndex = tabAttr !== null && tabAttr !== '-1';
      if ((isNativeFocusable && tabAttr !== '-1') || hasTabIndex) {
        result.push(child);
      }
      visit(child);
    }
  };
  visit(root);
  return result;
}

/** Maps hardware keyboard input inside a dialog numeric field to NumberPad actions. */
export function handleDialogFieldKeyDown(
  e: KeyboardEvent<HTMLInputElement>,
  onPadKey: (key: NumberPadKey) => void,
  onPadNext: () => void,
  onPadDone: () => void,
): void {
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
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

export type DialogFocusOptions = {
  readonly active?: boolean | undefined;
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  readonly trapFocus?: boolean | undefined;
  readonly onEscape?: (() => void) | undefined;
};

/** Moves focus into a newly opened dialog/menu, optionally traps Tab, and restores focus on close. */
export function useDialogAutoFocus(
  dialogRef: RefObject<HTMLElement | null>,
  options?: DialogFocusOptions,
): void {
  const active = options?.active ?? true;
  const trapFocus = options?.trapFocus ?? false;
  const initialFocusRef = options?.initialFocusRef;
  const onEscapeRef = useRef(options?.onEscape);
  onEscapeRef.current = options?.onEscape;

  useEffect(() => {
    const el = dialogRef.current;
    if (!active || !el) return undefined;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTarget = initialFocusRef?.current ?? collectFocusableElements(el)[0] ?? el;
    if (!el.contains(prev)) {
      focusTarget.focus({ preventScroll: true });
    }

    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && onEscapeRef.current) {
        event.preventDefault();
        event.stopPropagation();
        onEscapeRef.current();
        return;
      }
      if (!trapFocus || event.key !== 'Tab') return;
      const items = collectFocusableElements(el);
      if (items.length === 0) {
        event.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || !el.contains(current)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (current === last || !el.contains(current)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    el.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('keydown', onKeyDown);
      if (prev && prev.isConnected) {
        const current = document.activeElement;
        if (current === null || current === document.body || el.contains(current)) {
          prev.focus({ preventScroll: true });
        }
      }
    };
  }, [active, dialogRef, initialFocusRef, trapFocus]);
}

/** Handles ArrowUp/ArrowDown/Home/End/Escape navigation inside a role="menu" container. */
export function handleMenuKeyDown(
  e: KeyboardEvent<HTMLElement>,
  container: HTMLElement | null,
  onClose?: () => void,
): void {
  if (!container) return;
  if (e.key === 'Escape') {
    if (onClose) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
    return;
  }
  const items = collectFocusableElements(container);
  if (items.length === 0) return;
  const idx = items.indexOf(document.activeElement as HTMLElement);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[(idx + 1) % items.length]?.focus({ preventScroll: true });
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    items[(idx <= 0 ? items.length : idx) - 1]?.focus({ preventScroll: true });
  } else if (e.key === 'Home') {
    e.preventDefault();
    items[0]?.focus({ preventScroll: true });
  } else if (e.key === 'End') {
    e.preventDefault();
    items[items.length - 1]?.focus({ preventScroll: true });
  }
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
