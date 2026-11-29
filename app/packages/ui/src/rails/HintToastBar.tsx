import type { ReactElement } from 'react';
import { UiIcon } from '../components/Icons';

export type ToastMessage = {
  readonly id: number;
  readonly text: string;
  readonly tone?: 'success' | 'warn' | undefined;
};

export type HintToastBarProps = {
  readonly hint: string;
  readonly toast: ToastMessage | null;
};

/** Displays the two-line wrapped hint or active toast below the top rail. */
export function HintToastBar({ hint, toast }: HintToastBarProps): ReactElement {
  if (toast) {
    const isWarn = toast.tone === 'warn';
    return (
      <div
        className={`toast-bar${isWarn ? ' toast-bar--warn' : ''}`}
        role="status"
        aria-live="polite"
        data-testid="toast-bar"
      >
        <UiIcon name="check" size={15} color={isWarn ? '#2a1200' : '#ffffff'} strokeWidth={2.6} />
        <span>{toast.text}</span>
      </div>
    );
  }

  return (
    <div className="hint-bar" data-testid="hint-bar">
      {hint}
    </div>
  );
}
