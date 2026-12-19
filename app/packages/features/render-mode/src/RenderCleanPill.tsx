import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';

export type RenderCleanPillProps = {
  readonly turntablePlaying: boolean;
  readonly onExitCleanView: () => void;
  readonly onToggleTurntable: () => void;
  readonly onCaptureSnapshot: () => void;
};

export function RenderCleanPill(p: RenderCleanPillProps): ReactElement | null {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="render-clean-pill"
      data-testid="render-clean-pill"
      role="toolbar"
      aria-label="Render Clean View controls"
    >
      <button
        type="button"
        className="render-clean-pill__btn"
        data-testid="render-clean-exit-btn"
        title="Exit Clean View (Esc)"
        onClick={p.onExitCleanView}
      >
        Exit Clean View (Esc)
      </button>
      <button
        type="button"
        className={`render-clean-pill__btn${p.turntablePlaying ? ' render-clean-pill__btn--active' : ''}`}
        data-testid="render-clean-turntable-btn"
        onClick={p.onToggleTurntable}
      >
        {p.turntablePlaying ? 'Pause' : 'Turntable'}
      </button>
      <button
        type="button"
        className="render-clean-pill__btn"
        data-testid="render-clean-snapshot-btn"
        onClick={p.onCaptureSnapshot}
      >
        Snapshot
      </button>
    </div>,
    document.body,
  );
}
