import { useEffect, useRef, type TouchEvent as ReactTouchEvent, type ReactElement } from 'react';

export type OptionHelpEntry = {
  readonly key: string;
  readonly title: string;
  readonly text: string;
};

/**
 * Triggers `onLongPress` after ~450 ms of stationary touch hold without interrupting clicks.
 */
export function useLongPressHelp(
  onLongPress: (entry: OptionHelpEntry) => void,
  delayMs = 450,
): {
  readonly bindLongPress: (entry: OptionHelpEntry) => {
    readonly onTouchStart: (e: ReactTouchEvent<HTMLElement>) => void;
    readonly onTouchMove: (e: ReactTouchEvent<HTMLElement>) => void;
    readonly onTouchEnd: () => void;
    readonly onTouchCancel: () => void;
  };
} {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef<{ readonly x: number; readonly y: number } | null>(null);

  const clear = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  };

  useEffect(() => clear, []);

  const bindLongPress = (entry: OptionHelpEntry) => ({
    onTouchStart: (e: ReactTouchEvent<HTMLElement>) => {
      const touch = e.touches[0];
      if (!touch) return;
      clear();
      startRef.current = { x: touch.clientX, y: touch.clientY };
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        startRef.current = null;
        onLongPress(entry);
      }, delayMs);
    },
    onTouchMove: (e: ReactTouchEvent<HTMLElement>) => {
      const touch = e.touches[0];
      if (!startRef.current || !touch) return;
      if (Math.hypot(touch.clientX - startRef.current.x, touch.clientY - startRef.current.y) > 8) {
        clear();
      }
    },
    onTouchEnd: clear,
    onTouchCancel: clear,
  });

  return { bindLongPress };
}

/**
 * Compact `?` info badge next to option labels: shows desktop hover tooltip via `data-tooltip`
 * and toggles the non-overlapping touch/keyboard help popover on click/tap.
 */
export function OptionHelpBadge(props: {
  readonly label: string;
  readonly helpText: string;
  readonly active?: boolean | undefined;
  readonly testId: string;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className={`opt-help-btn${props.active ? ' opt-help-btn--on' : ''}`}
      aria-label={`Help: ${props.label}`}
      aria-expanded={Boolean(props.active)}
      data-tooltip={props.helpText}
      data-testid={props.testId}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        props.onToggle();
      }}
    >
      <span className="opt-help-btn__dot" aria-hidden="true">
        ?
      </span>
    </button>
  );
}

/** Non-overlapping help banner docked above option fields so it never obscures the field being edited. */
export function OptionHelpPopover(props: {
  readonly entry: OptionHelpEntry | null;
  readonly onDismiss: () => void;
}): ReactElement | null {
  const { entry, onDismiss } = props;
  useEffect(() => {
    if (!entry) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, [entry, onDismiss]);

  if (!entry) return null;
  return (
    <div className="opt-help-popover" role="tooltip" data-testid="opt-help-popover">
      <div className="opt-help-popover__body">
        <strong>{entry.title}</strong>
        <span>{entry.text}</span>
      </div>
      <button
        type="button"
        className="opt-help-popover__close"
        aria-label="Close help"
        data-testid="opt-help-close"
        onClick={onDismiss}
      >
        ✕
      </button>
    </div>
  );
}
