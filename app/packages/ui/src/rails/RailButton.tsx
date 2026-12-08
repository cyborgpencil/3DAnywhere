import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  Ref,
} from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';

export type RailButtonProps = {
  readonly testId: string;
  readonly icon: UiIconName;
  readonly label: string;
  readonly tooltip: string;
  readonly active?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaPressed?: boolean | undefined;
  readonly ariaExpanded?: boolean | undefined;
  readonly dot?: boolean | undefined;
  readonly dotTestId?: string | undefined;
  readonly flyoutCorner?: boolean | undefined;
  readonly onClick?: (() => void) | undefined;
  readonly onPointerDownExtra?: ((e: ReactPointerEvent<HTMLButtonElement>) => void) | undefined;
  readonly onPointerMoveExtra?: ((e: ReactPointerEvent<HTMLButtonElement>) => void) | undefined;
  readonly onPointerUpExtra?: ((e: ReactPointerEvent<HTMLButtonElement>) => void) | undefined;
  readonly onPointerCancelExtra?: ((e: ReactPointerEvent<HTMLButtonElement>) => void) | undefined;
  readonly onContextMenu?: ((e: ReactMouseEvent<HTMLButtonElement>) => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly buttonRef?: Ref<HTMLButtonElement> | undefined;
};

/** Shared rail button with icon, label, tooltip, and hover/press pill hint forwarding. */
export function RailButton(props: RailButtonProps): ReactElement {
  const showHint = (): void => {
    props.onButtonHint?.(props.tooltip);
  };
  const hideHint = (): void => {
    props.onButtonHint?.(null);
  };
  const button = (
    <button
      ref={props.buttonRef}
      type="button"
      className={`rb${props.active ? ' rb--active' : ''}${props.disabled ? ' rb--inert' : ''}`}
      data-testid={props.testId}
      disabled={props.disabled}
      data-tooltip={props.disabled ? undefined : props.tooltip}
      aria-label={props.label}
      aria-pressed={props.ariaPressed}
      aria-expanded={props.ariaExpanded}
      onClick={() => {
        hideHint();
        props.onClick?.();
      }}
      onContextMenu={props.disabled ? undefined : props.onContextMenu}
      onPointerEnter={props.disabled ? undefined : showHint}
      onPointerLeave={props.disabled ? undefined : hideHint}
      onPointerDown={(e) => {
        if (props.disabled) return;
        showHint();
        props.onPointerDownExtra?.(e);
      }}
      onPointerMove={props.disabled ? undefined : props.onPointerMoveExtra}
      onPointerUp={(e) => {
        if (props.disabled) return;
        hideHint();
        props.onPointerUpExtra?.(e);
      }}
      onPointerCancel={(e) => {
        if (props.disabled) return;
        hideHint();
        props.onPointerCancelExtra?.(e);
      }}
      onFocus={props.disabled ? undefined : showHint}
      onBlur={props.disabled ? undefined : hideHint}
    >
      <UiIcon name={props.icon} size={22} />
      <span>{props.label}</span>
      {props.dot ? <i className="rb__dot" data-testid={props.dotTestId} /> : null}
      {props.flyoutCorner ? <span className="rb__flyout-corner" aria-hidden="true" /> : null}
    </button>
  );

  if (!props.disabled) {
    return button;
  }

  return (
    <span
      className="rb-slot"
      data-tooltip={props.tooltip}
      onPointerEnter={showHint}
      onPointerLeave={hideHint}
      onPointerDown={showHint}
      onPointerUp={hideHint}
      onPointerCancel={hideHint}
    >
      {button}
    </span>
  );
}
