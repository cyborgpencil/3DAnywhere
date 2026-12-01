import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from './dialogHooks';
import './popups.css';

export type BlockedMovePromptProps = {
  readonly visible: boolean;
  readonly promptPrefix: string;
  readonly promptHighlight: string;
  readonly promptSuffix: string;
  readonly onApplyFix: () => void;
  readonly onNotNow: () => void;
};

/** Bottom-centre auto-fix prompt shown on lift after a blocked node drag (DESIGN.md §8, Q6.1). */
export function BlockedMovePrompt({
  visible,
  promptPrefix,
  promptHighlight,
  promptSuffix,
  onApplyFix,
  onNotNow,
}: BlockedMovePromptProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const notNowRef = useRef<HTMLButtonElement>(null);

  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: applyRef,
    trapFocus: true,
    onEscape: onNotNow,
  });

  if (!visible) {
    return null;
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key !== 'Enter') {
      return;
    }
    if (e.target === notNowRef.current) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    onApplyFix();
  };

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="blocked-fix"
      role="alertdialog"
      aria-modal="true"
      aria-label="Auto-fix blocked move"
      data-testid="blocked-move-prompt"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onKeyDown={onKeyDown}
    >
      <div className="blocked-fix__text">
        <UiIcon name="warning" size={18} color="var(--color-accent-minor)" strokeWidth={2} />
        <span>
          {promptPrefix}
          <strong>{promptHighlight}</strong>
          {promptSuffix}
        </span>
      </div>
      <div className="blocked-fix__actions">
        <button
          ref={notNowRef}
          type="button"
          className="blocked-fix__btn blocked-fix__btn--no"
          data-testid="blocked-move-not-now"
          data-tooltip="Keep locked (Esc)"
          onClick={onNotNow}
        >
          Not now
        </button>
        <button
          ref={applyRef}
          type="button"
          className="blocked-fix__btn blocked-fix__btn--ok"
          data-testid="blocked-move-apply-fix"
          data-tooltip="Apply fix (Enter)"
          onClick={onApplyFix}
        >
          <UiIcon name="check" size={15} color="var(--color-on-accent)" strokeWidth={2.4} />
          <span>Apply fix</span>
        </button>
      </div>
    </section>
  );
}
