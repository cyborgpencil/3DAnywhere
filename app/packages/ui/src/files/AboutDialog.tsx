import { useRef, type ReactElement } from 'react';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import '../popups/popups.css';

export type AboutDialogProps = {
  readonly visible: boolean;
  readonly appVersion: string;
  readonly onClose: () => void;
};

/** About and third-party licence summary for Phase 1 acceptance. */
export function AboutDialog(props: AboutDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: props.visible,
    initialFocusRef: closeRef,
    trapFocus: true,
    onEscape: props.onClose,
  });
  if (!props.visible) {
    return null;
  }
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="confirm-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="About 3DAnywhere"
      data-testid="about-dialog"
    >
      <h2 className="confirm-dialog__title">3DAnywhere v{props.appVersion}</h2>
      <p className="confirm-dialog__body">
        This app is MIT. OpenCascade (`replicad-opencascadejs@1.2.1`) and planegcs
        (`@salusoft89/planegcs@1.3.0`) are LGPL-2.1 and load as separate WASM modules that can be
        replaced. Licence texts are in the repository `licenses/` folder (`NOTICE.md`,
        `LGPL-2.1.txt`).
      </p>
      <div className="confirm-dialog__actions">
        <button
          ref={closeRef}
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--apply"
          data-testid="about-close"
          onClick={props.onClose}
        >
          Close
        </button>
      </div>
    </section>
  );
}
