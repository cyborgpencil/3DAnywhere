import type { ReactElement } from 'react';

export type UpdatePromptProps = {
  readonly visible: boolean;
  readonly isApplying: boolean;
  readonly errorMessage: string | null;
  readonly onAccept: () => void;
  readonly onDismiss: () => void;
};

/** Prompts the user before saving and reloading when a new PWA version is ready (set-03). */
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
      className="update-prompt update-prompt--card"
      role="status"
      aria-live="polite"
      aria-label="Update available"
      data-testid="update-prompt"
    >
      <div className="update-prompt__copy">
        <p className="update-prompt__body">
          <strong className="update-prompt__title">Update available</strong> · A new version of
          3DAnywhere is ready. Updating saves your project first, then reloads.
        </p>
        {errorMessage !== null ? (
          <p className="update-prompt__error" role="alert" data-testid="update-prompt-error">
            {errorMessage}
          </p>
        ) : null}
      </div>
      <div className="update-prompt__actions">
        <button
          type="button"
          className="update-prompt__btn"
          disabled={isApplying}
          data-tooltip="Keep editing and update later"
          onClick={onDismiss}
          data-testid="update-prompt-dismiss"
        >
          Later
        </button>
        <button
          type="button"
          className="update-prompt__btn update-prompt__btn--primary"
          disabled={isApplying}
          data-tooltip="Save your project and reload with the new version"
          onClick={onAccept}
          data-testid="update-prompt-accept"
        >
          {isApplying ? 'Saving…' : 'Save & update'}
        </button>
      </div>
    </section>
  );
}
