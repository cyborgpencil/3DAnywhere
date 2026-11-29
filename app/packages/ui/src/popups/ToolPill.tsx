import type { ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import './popups.css';

export type ToolPillProps = {
  readonly icon: UiIconName;
  readonly summary: string;
  readonly readyToApply: boolean;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onExpand: () => void;
};

/** Compact lower-left pill shown when empty canvas is tapped or popup is collapsed. */
export function ToolPill({
  icon,
  summary,
  readyToApply,
  onApply,
  onCancel,
  onExpand,
}: ToolPillProps): ReactElement {
  return (
    <div className="pillp" role="region" aria-label={summary} data-testid="tool-popup-pill">
      <UiIcon name={icon} size={16} />
      <span>{summary}</span>
      <button
        type="button"
        className={`pillp__btn pillp__btn--ok${readyToApply ? ' pillp__btn--ok-glow' : ''}`}
        aria-label="Apply"
        onClick={onApply}
        data-testid="tool-pill-apply"
      >
        <UiIcon name="check" size={16} color="#ffffff" strokeWidth={2.6} />
      </button>
      <button
        type="button"
        className="pillp__btn pillp__btn--no"
        aria-label="Cancel"
        onClick={onCancel}
        data-testid="tool-pill-cancel"
      >
        <UiIcon name="x" size={16} color="#ffffff" strokeWidth={2.6} />
      </button>
      <button
        type="button"
        className="pillp__btn"
        aria-label="Expand tool options"
        onClick={onExpand}
        data-testid="tool-pill-expand"
      >
        <UiIcon name="chevu" size={16} />
      </button>
    </div>
  );
}
