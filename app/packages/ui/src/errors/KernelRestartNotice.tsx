import type { ReactElement } from 'react';
import './KernelRestartNotice.css';

export type KernelRestartNoticeReason = 'crash' | 'timeout' | 'heap-recycle';

export type KernelRestartNoticeProps = {
  readonly visible: boolean;
  readonly reason: KernelRestartNoticeReason;
  readonly onDismiss: () => void;
  readonly onPauseAutoHide?: ((paused: boolean) => void) | undefined;
};

function reasonDetail(reason: KernelRestartNoticeReason): string {
  return reason === 'heap-recycle' ? 'Memory refreshed' : 'Model restored';
}

/** Compact auto-dismissing status notice shown after supervised kernel respawn or heap recycle. */
export function KernelRestartNotice(props: KernelRestartNoticeProps): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  const detail = reasonDetail(props.reason);
  return (
    <div
      className="kernel-restart-notice"
      role="status"
      aria-live="polite"
      data-testid="kernel-restart-notice"
      data-reason={props.reason}
      onMouseEnter={() => {
        props.onPauseAutoHide?.(true);
      }}
      onMouseLeave={() => {
        props.onPauseAutoHide?.(false);
      }}
      onFocus={() => {
        props.onPauseAutoHide?.(true);
      }}
      onBlur={() => {
        props.onPauseAutoHide?.(false);
      }}
    >
      <span className="kernel-restart-notice__dot" aria-hidden="true" />
      <span className="kernel-restart-notice__title">Engine restarted</span>
      <span className="kernel-restart-notice__sep" aria-hidden="true">
        ·
      </span>
      <span className="kernel-restart-notice__detail" data-testid="kernel-restart-detail">
        {detail}
      </span>
      <button
        type="button"
        className="kernel-restart-notice__dismiss"
        data-testid="kernel-restart-dismiss"
        aria-label="Dismiss engine restarted notice"
        title="Dismiss engine restarted notice (Esc)"
        onClick={props.onDismiss}
      >
        ×
      </button>
    </div>
  );
}
