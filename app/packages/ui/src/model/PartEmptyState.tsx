import type { ReactElement } from 'react';
import './model-chrome.css';

export type PartEmptyStateProps = {
  readonly visible: boolean;
  readonly onSwitchToSketch: () => void;
  readonly onOpenImport: () => void;
};

/**
 * Non-blocking Part mode empty state card (`design/part-mode/mockups/part-01-empty-state.png`).
 * Outer wrapper has `pointer-events: none` so orbit, selection, and ViewCube stay clickable.
 */
export function PartEmptyState(props: PartEmptyStateProps): ReactElement | null {
  if (!props.visible) return null;
  return (
    <div className="part-empty-wrap" aria-live="polite">
      <div className="part-empty-card" data-testid="part-empty-state">
        <div className="part-empty-card__title">No bodies yet</div>
        <div className="part-empty-card__sub">
          Draw a sketch or import a model to build parts. Orbit and ViewCube stay active.
        </div>
        <div className="part-empty-card__actions">
          <button
            type="button"
            className="part-empty-card__btn part-empty-card__btn--pri"
            data-testid="part-empty-switch-sketch"
            onClick={props.onSwitchToSketch}
          >
            Switch to Sketch
          </button>
          <button
            type="button"
            className="part-empty-card__btn"
            data-testid="part-empty-import"
            onClick={props.onOpenImport}
          >
            Open / Import…
          </button>
        </div>
      </div>
    </div>
  );
}
