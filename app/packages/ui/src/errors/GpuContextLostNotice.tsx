import type { ReactElement } from 'react';
import './GpuContextLostNotice.css';

export type GpuContextLostNoticeProps = {
  readonly visible: boolean;
  readonly retrying?: boolean | undefined;
  readonly lowQualityFallback?: boolean | undefined;
  readonly lossCount?: number | undefined;
  readonly copyStatus?: string | null | undefined;
  readonly onRetry: () => void;
  readonly onCopyReport?: (() => void) | undefined;
};

/** Floating notice shown when the WebGL graphics context is lost, offering Retry and low-quality status. */
export function GpuContextLostNotice(props: GpuContextLostNoticeProps): ReactElement | null {
  if (!props.visible) return null;
  const retrying = Boolean(props.retrying);
  const lowQuality = Boolean(props.lowQualityFallback);
  const copyLabel = props.copyStatus ? props.copyStatus : 'Copy error report';
  const body = retrying
    ? 'Restoring the 3D view…'
    : lowQuality
      ? 'The graphics context was lost again. Retry reloads in lower quality (1x, antialiasing off). Your project is unchanged.'
      : 'The graphics context was lost. Your project is unchanged.';
  return (
    <section
      role="alert"
      aria-live="assertive"
      className="gpu-loss-notice"
      data-testid="gpu-context-lost-notice"
      data-quality-mode={lowQuality ? 'low' : 'normal'}
      data-loss-count={props.lossCount ?? 0}
    >
      <div className="gpu-loss-notice__hd">
        <h3 className="gpu-loss-notice__title">3D graphics paused</h3>
        {lowQuality ? (
          <span className="gpu-loss-notice__badge" data-testid="gpu-context-quality-badge">
            Lower quality
          </span>
        ) : null}
      </div>
      <p className="gpu-loss-notice__msg" data-testid="gpu-context-lost-message">
        {body}
      </p>
      <div className="gpu-loss-notice__actions">
        <button
          type="button"
          className="gpu-loss-notice__btn gpu-loss-notice__btn--primary"
          data-testid="gpu-context-retry"
          disabled={retrying}
          onClick={props.onRetry}
        >
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
        {props.onCopyReport ? (
          <button
            type="button"
            className="gpu-loss-notice__btn"
            data-testid="gpu-context-copy-report"
            onClick={props.onCopyReport}
          >
            {copyLabel}
          </button>
        ) : null}
      </div>
    </section>
  );
}
