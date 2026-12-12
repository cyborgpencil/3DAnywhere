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

function stopNativePropagation(e: KeyboardEvent<HTMLElement>): void {
  e.stopPropagation();
  const native = e.nativeEvent as { stopPropagation?: () => void } | undefined;
  native?.stopPropagation?.();
}

function stepFocusFromEditingField(
  dialogEl: HTMLElement,
  inputEl: HTMLInputElement,
  shiftKey: boolean,
  onCommit: () => void,
  onOpenField?: (fieldKey: string) => void,
): void {
  const items = collectFocusableElements(dialogEl);
  const idx = items.indexOf(inputEl);
  const nextIdx = shiftKey
    ? idx <= 0
      ? items.length - 1
      : idx - 1
    : idx < 0 || idx >= items.length - 1
      ? 0
      : idx + 1;
  const target = items[nextIdx];
  if (!target || target === inputEl) {
    onCommit();
    return;
  }
  const nextFieldKey = target.getAttribute('data-dialog-field-key');
  if (nextFieldKey && onOpenField) {
    onOpenField(nextFieldKey);
    return;
  }
  onCommit();
  target.focus({ preventScroll: true });
}

export type DialogFieldKeyOptions = {
  readonly isDesktop?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly applyDisabled?: boolean | undefined;
  readonly onApply?: (() => void) | undefined;
  readonly onOpenField?: ((fieldKey: string) => void) | undefined;
  readonly dialogRef?: RefObject<HTMLElement | null> | undefined;
};

/** Maps hardware keyboard input inside a dialog numeric field to NumberPad and desktop actions. */
export function handleDialogFieldKeyDown(
  e: KeyboardEvent<HTMLInputElement>,
  onPadKey: (key: NumberPadKey) => void,
  onPadNext: () => void,
  onPadDone: () => void,
  options?: DialogFieldKeyOptions,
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
    stopNativePropagation(e);
    if (options?.isDesktop && !options.padVisible && options.dialogRef?.current) {
      stepFocusFromEditingField(
        options.dialogRef.current,
        e.currentTarget,
        e.shiftKey,
        onPadDone,
        options.onOpenField,
      );
      return;
    }
    onPadNext();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    stopNativePropagation(e);
    if (options?.isDesktop && options.onApply && !options.applyDisabled) {
      onPadDone();
      options.onApply();
      return;
    }
    onPadDone();
  }
}

/** Handles Enter (desktop apply) and numeric keystrokes on a focused closed field button. */
export function handleDialogClosedFieldKeyDown(
  e: KeyboardEvent<HTMLButtonElement>,
  options: {
    readonly fieldKey: string;
    readonly readOnly: boolean;
    readonly isDesktop: boolean;
    readonly applyDisabled?: boolean | undefined;
    readonly onApply?: (() => void) | undefined;
    readonly onOpenField: (key: string) => void;
    readonly onPadKey: (key: NumberPadKey) => void;
  },
): void {
  if (options.readOnly || e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
  if (e.key === 'Enter' && options.isDesktop && options.onApply) {
    e.preventDefault();
    stopNativePropagation(e);
    if (!options.applyDisabled) {
      options.onApply();
    }
    return;
  }
  const mapped = mapKeyboardKeyToPadKey(e.key);
  if (!mapped) return;
  e.preventDefault();
  e.stopPropagation();
  options.onOpenField(options.fieldKey);
  options.onPadKey(mapped);
}

export type DialogFocusOptions = {
  readonly active?: boolean | undefined;
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  readonly trapFocus?: boolean | undefined;
  readonly onEscape?: (() => void) | undefined;
};

function stepTrappedTabFocus(el: HTMLElement, event: globalThis.KeyboardEvent): void {
  if (
    event.target instanceof HTMLInputElement &&
    event.target.hasAttribute('data-dialog-field-key')
  ) {
    return;
  }
  const items = collectFocusableElements(el);
  if (items.length === 0) {
    event.preventDefault();
    el.focus({ preventScroll: true });
    return;
  }
  const current = document.activeElement;
  const idx = current instanceof HTMLElement ? items.indexOf(current) : -1;
  const nextIdx = event.shiftKey
    ? idx <= 0
      ? items.length - 1
      : idx - 1
    : idx < 0 || idx >= items.length - 1
      ? 0
      : idx + 1;
  event.preventDefault();
  items[nextIdx]?.focus({ preventScroll: true });
}

/** Moves focus into a newly opened dialog/menu, optionally traps Tab, and restores focus on close. */
export function useDialogAutoFocus(
  dialogRef: RefObject<HTMLElement | null>,
  options?: DialogFocusOptions,
): void {
  const active = options?.active ?? true;
  const trapFocusRef = useRef(options?.trapFocus ?? false);
  trapFocusRef.current = options?.trapFocus ?? false;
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
      if (!trapFocusRef.current || event.key !== 'Tab') return;
      stepTrappedTabFocus(el, event);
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
  }, [active, dialogRef, initialFocusRef]);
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
  if (e.target instanceof HTMLInputElement && e.target.type === 'range') {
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
    // Let focused buttons (Cancel, segments, keypad, OK) activate without triggering window session.apply or NumberPad Enter.
    stopNativePropagation(e);
    return;
  }
  e.preventDefault();
  stopNativePropagation(e);
  if (!applyDisabled) {
    onApply();
  }
}

function hasAncestorTestId(target: EventTarget | null, ids: ReadonlySet<string>): boolean {
  let node = target instanceof Node ? target : null;
  while (node) {
    if (node instanceof HTMLElement) {
      const id = node.getAttribute('data-testid');
      if (id && ids.has(id)) {
        return true;
      }
    }
    node = node.parentNode;
  }
  return false;
}

/** Closes a floating popup or docked panel on a single outside pointerdown. */
export function useOutsideClickClose(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onClose: (() => void) | undefined,
  ignoreTestIds?: readonly string[],
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const ignoreKey = ignoreTestIds?.join('\n') ?? '';

  useEffect(() => {
    if (!active) return;
    const ignored = new Set<string>([
      'number-pad',
      'rail-units-toggle',
      ...(ignoreKey ? ignoreKey.split('\n') : []),
    ]);
    const handlePointerDown = (event: PointerEvent): void => {
      const cb = onCloseRef.current;
      const el = ref.current;
      if (!cb || !el) return;
      const target = event.target;
      if (target instanceof Node && el.contains(target)) {
        return;
      }
      if (hasAncestorTestId(target, ignored)) {
        return;
      }
      cb();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [active, ignoreKey, ref]);
}
