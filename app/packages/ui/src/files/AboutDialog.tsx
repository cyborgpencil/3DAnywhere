import { useEffect, useRef, type ReactElement } from 'react';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';

export type AboutDialogProps = {
  readonly visible: boolean;
  readonly appVersion: string;
  readonly onClose: () => void;
};

/** About and third-party licence summary (set-03). */
export function AboutDialog({
  visible,
  appVersion,
  onClose,
}: AboutDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: closeRef,
    trapFocus: true,
    onEscape: onClose,
  });
  useEffect(() => {
    if (!visible) return undefined;
    const onWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  }, [visible, onClose]);
  if (!visible) {
    return null;
  }
  return (
    <div className="about-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="about-modal"
        role="dialog"
        aria-modal="true"
        aria-label="About 3DAnywhere"
        data-testid="about-dialog"
      >
        <div className="about-modal__hd">
          <h2 className="about-modal__title">About 3DAnywhere</h2>
          <span className="about-modal__ver" data-testid="about-version">
            {appVersion.includes('(') ? `v${appVersion}` : `v${appVersion} (SemVer)`}
          </span>
        </div>
        <p className="about-modal__body">
          This app is <strong>MIT</strong>. OpenCascade (<code>replicad-opencascadejs@1.2.1</code>)
          and planegcs (<code>@salusoft89/planegcs@1.3.0</code>) are <strong>LGPL-2.1</strong> and
          load as separate WASM modules that can be replaced. Licence texts are in{' '}
          <code>licenses/</code> (<code>NOTICE.md</code>, <code>LGPL-2.1.txt</code>).
        </p>
        <div className="about-modal__actions">
          <button
            ref={closeRef}
            type="button"
            className="about-modal__btn"
            data-testid="about-close"
            data-tooltip="Close About dialog (Esc)"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
