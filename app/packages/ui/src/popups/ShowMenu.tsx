import { useRef, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { handleMenuKeyDown, useDialogAutoFocus, useOutsideClickClose } from './dialogHooks';
import './popups.css';

export type ShowMenuProps = {
  readonly showSketchDimensions: boolean;
  readonly constraintIconsVisible: boolean;
  readonly onToggleShowSketchDimensions: () => void;
  readonly onToggleConstraintIcons: () => void;
  readonly onClose?: (() => void) | undefined;
};

/** Right-rail Show menu with checkable visibility toggles. */
export function ShowMenu(props: ShowMenuProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(menuRef);
  useOutsideClickClose(menuRef, true, props.onClose, ['rail-show']);
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="showm"
      role="menu"
      aria-label="Show options"
      data-testid="show-menu"
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, props.onClose);
      }}
    >
      <div className="morem__hd-row">
        <div className="morem__hd">SHOW</div>
        {props.onClose ? (
          <button
            type="button"
            className="morem__close"
            aria-label="Close Show menu"
            data-tooltip="Close (Esc)"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={props.onClose}
            data-testid="show-menu-close"
          >
            <UiIcon name="x" size={13} />
          </button>
        ) : null}
      </div>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={props.showSketchDimensions}
        className="showm__item"
        onClick={props.onToggleShowSketchDimensions}
        data-testid="show-sketch-dimensions"
      >
        <span className={`snapm__cb${props.showSketchDimensions ? ' snapm__cb--on' : ''}`}>
          {props.showSketchDimensions ? (
            <UiIcon name="check" size={13} color="#00231f" strokeWidth={3} />
          ) : null}
        </span>
        <span>Show sketch dimensions</span>
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={props.constraintIconsVisible}
        className="showm__item"
        onClick={props.onToggleConstraintIcons}
        data-testid="show-constraints"
      >
        <span className={`snapm__cb${props.constraintIconsVisible ? ' snapm__cb--on' : ''}`}>
          {props.constraintIconsVisible ? (
            <UiIcon name="check" size={13} color="#00231f" strokeWidth={3} />
          ) : null}
        </span>
        <span>Show constraints</span>
      </button>
    </section>
  );
}
