import { useRef, type ReactElement } from 'react';
import type { BridgeMode } from '@3da/core';
import { useDialogAutoFocus } from '@3da/ui';

export type BridgeSelfIntersectionPrompt = {
  readonly bodyName: string;
  readonly lengthMm: number;
};

/**
 * Confirmation modal shown when a Bridge or Support passes through existing solid material (`bridge-12-self-intersect-warning`).
 * Focuses `Cancel` safely by default and keeps `Flip direction` Support-only.
 */
export function BridgeSelfIntersectModal(props: {
  readonly info: BridgeSelfIntersectionPrompt;
  readonly mode: BridgeMode;
  readonly onKeep: () => void;
  readonly onFlipDirection: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const modalRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(modalRef, {
    active: true,
    trapFocus: true,
    initialFocusRef: cancelRef,
    onEscape: props.onCancel,
  });

  const isSupport = props.mode === 'support';
  return (
    <div
      ref={modalRef}
      className="dlg-card bridge-intersect-modal"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="bridge-intersect-title"
      data-testid="bridge-self-intersect-dialog"
      tabIndex={-1}
    >
      <div id="bridge-intersect-title" className="bridge-intersect-modal__title">
        <span aria-hidden="true">⚠</span>
        <span>{`Bridge passes through ${props.info.bodyName}`}</span>
      </div>
      <p className="bridge-intersect-modal__body">
        {`Straight bridge path crosses ${props.info.lengthMm.toFixed(1)} mm of internal material.`}
      </p>
      <div className="bridge-intersect-modal__actions">
        <button
          type="button"
          className="bridge-intersect-btn"
          data-testid="bridge-warn-keep"
          onClick={props.onKeep}
        >
          <span>Keep (fuse anyway)</span>
        </button>
        <button
          type="button"
          className="bridge-intersect-btn"
          data-testid="bridge-warn-flip"
          disabled={!isSupport}
          title={
            isSupport ? 'Flip Support ray to opposite direction' : 'Available in Support mode only'
          }
          onClick={props.onFlipDirection}
        >
          <span>Flip direction</span>
          {!isSupport ? <span className="bridge-intersect-btn__hint">Support only</span> : null}
        </button>
        <button
          ref={cancelRef}
          type="button"
          className="bridge-intersect-btn bridge-intersect-btn--cancel"
          data-testid="bridge-warn-cancel"
          onClick={props.onCancel}
        >
          <span>Cancel</span>
        </button>
      </div>
    </div>
  );
}
