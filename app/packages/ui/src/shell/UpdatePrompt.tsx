import type { ReactElement } from 'react';

export type UpdatePromptProps = {
  readonly visible: boolean;
  readonly isApplying: boolean;
  readonly errorMessage: string | null;
  readonly onAccept: () => void;
  readonly onDismiss: () => void;
};

/** Prompts the user before saving and reloading when a new PWA version is ready. */
export function UpdatePrompt({
  visible,
  isApplying,
  errorMessage,
  onAccept,
  onDismiss,
}: UpdatePromptProps): ReactElement | null {
  if (!visible) {
    return null;
  }

  return (
    <section
      className="update-prompt"
      role="status"
      aria-live="polite"
      aria-label="Update available"
      data-testid="update-prompt"
    >
      <h2 className="update-prompt__title">Update available</h2>
      <p className="update-prompt__body">Save your work and reload to use the latest version.</p>
      {errorMessage !== null ? (
        <p className="update-prompt__error" role="alert" data-testid="update-prompt-error">
          {errorMessage}
        </p>
      ) : null}
      <div className="update-prompt__actions">
        <button
          type="button"
          className="update-prompt__btn update-prompt__btn--primary"
          disabled={isApplying}
          onClick={onAccept}
          data-testid="update-prompt-accept"
        >
          {isApplying ? 'Saving…' : 'Save & reload'}
        </button>
        <button
          type="button"
          className="update-prompt__btn"
          disabled={isApplying}
          onClick={onDismiss}
          data-testid="update-prompt-dismiss"
        >
          Later
        </button>
      </div>
    </section>
  );
}
