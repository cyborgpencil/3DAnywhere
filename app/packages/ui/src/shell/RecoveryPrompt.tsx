import { useRef, type ReactElement } from 'react';
import { useDialogAutoFocus } from '../popups/dialogHooks';

export type RecoveryPromptProps = {
  readonly visible: boolean;
  readonly projectName: string;
  readonly snapshotTimeLabel?: string | undefined;
  readonly isBusy: boolean;
  readonly errorMessage: string | null;
  readonly onRestore: () => void;
  readonly onDiscard: () => void;
};

/** Prompts on launch when a newer autosave snapshot exists than the last acknowledged save. */
export function RecoveryPrompt({
  visible,
  projectName,
  snapshotTimeLabel,
  isBusy,
  errorMessage,
  onRestore,
  onDiscard,
}: RecoveryPromptProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const discardRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: discardRef,
    trapFocus: true,
  });
  if (!visible) {
    return null;
  }

  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="shell-prompt"
      role="alertdialog"
      aria-modal="true"
      aria-label="Recover unsaved work"
      data-testid="recovery-prompt"
    >
      <h2 className="shell-prompt__title">Recover unsaved work?</h2>
      <p className="shell-prompt__body">
        A newer autosave was found for {projectName}
        {snapshotTimeLabel ? ` (${snapshotTimeLabel})` : ''}.
      </p>
      {errorMessage !== null ? (
        <p className="shell-prompt__error" role="alert" data-testid="recovery-prompt-error">
          {errorMessage}
        </p>
      ) : null}
      <div className="shell-prompt__actions">
        <button
          type="button"
          className="shell-prompt__btn shell-prompt__btn--primary"
          disabled={isBusy}
          onClick={onRestore}
          data-testid="recovery-prompt-restore"
        >
          {isBusy ? 'Restoring…' : 'Restore'}
        </button>
        <button
          ref={discardRef}
          type="button"
          className="shell-prompt__btn"
          disabled={isBusy}
          onClick={onDiscard}
          data-testid="recovery-prompt-discard"
        >
          Discard
        </button>
      </div>
    </section>
  );
}
