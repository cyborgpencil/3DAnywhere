import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { computeTooltipPosition, type LayoutRect, type ViewportSize } from './layout';

export const TOOLTIP_DELAY_MS = 400;

export type ActiveTooltip = {
  readonly text: string;
  readonly anchor: LayoutRect;
  readonly trigger: HTMLElement;
};

export type TooltipParts = {
  readonly label: string;
  readonly shortcut: string | null;
};

/** Splits trailing shortcut badge e.g. "Line (L)" -> { label: "Line", shortcut: "L" }. */
export function parseTooltipText(raw: string): TooltipParts {
  const match = /^(.*)\s\(([^()]+)\)$/.exec(raw);
  if (!match?.[1] || !match[2]) {
    return { label: raw, shortcut: null };
  }
  return { label: match[1], shortcut: match[2] };
}

function findTooltipTrigger(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const el = target.closest('[data-tooltip]');
  return el instanceof HTMLElement ? el : null;
}

function measureRelativeAnchor(el: HTMLElement, root: HTMLElement): LayoutRect {
  const r = el.getBoundingClientRect();
  const rootRect = root.getBoundingClientRect();
  return {
    x: r.left - rootRect.left,
    y: r.top - rootRect.top,
    width: r.width,
    height: r.height,
  };
}

function readViewport(root: HTMLElement | null, propViewport?: ViewportSize): ViewportSize {
  if (propViewport && propViewport.width > 0 && propViewport.height > 0) {
    return propViewport;
  }
  if (root) {
    const r = root.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return { width: r.width, height: r.height };
    }
  }
  return { width: window.innerWidth || 1280, height: window.innerHeight || 720 };
}

function useTooltipTimers(shellRef: RefObject<HTMLElement | null>) {
  const [tip, setTip] = useState<ActiveTooltip | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardNavRef = useRef(false);
  const tipVisibleRef = useRef(false);

  useEffect(() => {
    tipVisibleRef.current = tip !== null;
  }, [tip]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setTip(null);
  }, [clearTimer]);

  const scheduleFor = useCallback(
    (trigger: HTMLElement) => {
      const text = trigger.getAttribute('data-tooltip');
      if (!text || !shellRef.current) return;
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (!trigger.isConnected || !shellRef.current) return;
        setTip({ text, anchor: measureRelativeAnchor(trigger, shellRef.current), trigger });
      }, TOOLTIP_DELAY_MS);
    },
    [clearTimer, shellRef],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
        keyboardNavRef.current = true;
      }
      if (event.key === 'Escape') {
        // Esc hides a tooltip but still reaches the app, so one Esc also cancels the open tool
        // (tool behaviour contract, design/DESIGN.md §4).
        clearTimer();
        if (tipVisibleRef.current) setTip(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      clearTimer();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [clearTimer]);

  return { tip, setTip, hide, scheduleFor, keyboardNavRef };
}

function useMeasureTooltip(
  tipRef: RefObject<HTMLDivElement | null>,
  tip: ActiveTooltip | null,
): { readonly width: number; readonly height: number } {
  const [tipSize, setTipSize] = useState<{ readonly width: number; readonly height: number }>({
    width: 140,
    height: 28,
  });

  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || !tip) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setTipSize((prev) =>
        Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
          ? prev
          : { width: r.width, height: r.height },
      );
    }
  }, [tip, tipRef]);

  return tipSize;
}

/** Manages mouse-hover and keyboard-focus 400 ms desktop tooltip state without showing on touch/pen. */
export function useDesktopTooltip(
  shellRef: RefObject<HTMLElement | null>,
  viewport?: ViewportSize,
) {
  const tipRef = useRef<HTMLDivElement>(null);
  const { tip, setTip, hide, scheduleFor, keyboardNavRef } = useTooltipTimers(shellRef);
  const tipSize = useMeasureTooltip(tipRef, tip);

  const onPointerOver = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.pointerType !== 'mouse') return;
    keyboardNavRef.current = false;
    if (tipRef.current && event.target instanceof Node && tipRef.current.contains(event.target)) {
      return;
    }
    const trigger = findTooltipTrigger(event.target);
    if (trigger && tip?.trigger !== trigger) {
      setTip(null);
      scheduleFor(trigger);
    }
  };

  const onPointerOut = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.pointerType !== 'mouse') return;
    const related = event.relatedTarget;
    if (tipRef.current && related instanceof Node && tipRef.current.contains(related)) return;
    const trigger = findTooltipTrigger(event.target);
    if (trigger && trigger === findTooltipTrigger(related)) return;
    hide();
  };

  const pos = tip
    ? computeTooltipPosition(tip.anchor, tipSize, readViewport(shellRef.current, viewport))
    : null;

  return {
    tipRef,
    text: tip?.text ?? null,
    pos,
    shellHandlers: {
      onPointerOver,
      onPointerOut,
      onPointerDown: () => {
        keyboardNavRef.current = false;
        hide();
      },
      onFocusCapture: (event: ReactFocusEvent<HTMLElement>) => {
        if (!keyboardNavRef.current) return;
        const trigger = findTooltipTrigger(event.target);
        if (trigger) scheduleFor(trigger);
      },
      onBlurCapture: (event: ReactFocusEvent<HTMLElement>) => {
        if (findTooltipTrigger(event.target)) hide();
      },
    },
  };
}
