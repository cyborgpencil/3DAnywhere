import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import './popups.css';

export type ToolPillProps = {
  readonly title: string;
  readonly readyToApply: boolean;
  readonly applyDisabled?: boolean | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onExpand: () => void;
};

/** Compact v2 pill (×, ✓, ⤢ Tool) shown at the dialog spot after an empty-canvas tap (sketch-10). */
export function ToolPill({
  title,
  readyToApply,
  applyDisabled = false,
  onApply,
  onCancel,
  onExpand,
}: ToolPillProps): ReactElement {
  return (
    <div
      className="dlpill"
      role="region"
      aria-label={`${title} dialog minimized`}
      data-testid="tool-popup-pill"
      onClick={onExpand}
    >
      <button
        type="button"
        className="dlpill__btn dlpill__btn--no"
        aria-label="Cancel"
        data-tooltip="Cancel (Esc)"
        onClick={(e) => {
          e.stopPropagation();
          onCancel();
        }}
        data-testid="tool-pill-cancel"
      >
        <UiIcon name="x" size={14} strokeWidth={2.5} />
      </button>
      <button
        type="button"
        className={`dlpill__btn dlpill__btn--ok${readyToApply && !applyDisabled ? ' dlg-btn--ok-glow' : ''}`}
        aria-label="OK"
        data-tooltip={applyDisabled ? 'OK: resolve conflict first' : 'OK (Enter)'}
        disabled={applyDisabled}
        onClick={(e) => {
          e.stopPropagation();
          onApply();
        }}
        data-testid="tool-pill-apply"
      >
        <UiIcon name="check" size={14} strokeWidth={2.5} />
      </button>
      <button
        type="button"
        className="dlpill__btn dlpill__btn--expand"
        aria-label={`Expand ${title} options`}
        data-tooltip={`Expand ${title} dialog`}
        onClick={(e) => {
          e.stopPropagation();
          onExpand();
        }}
        data-testid="tool-pill-expand"
      >
        <span>⤢ {title}</span>
      </button>
    </div>
  );
}
