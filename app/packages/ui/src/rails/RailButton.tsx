import type { ReactElement, Ref } from 'react';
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
  readonly onClick?: (() => void) | undefined;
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
      onPointerEnter={props.disabled ? undefined : showHint}
      onPointerLeave={props.disabled ? undefined : hideHint}
      onPointerDown={props.disabled ? undefined : showHint}
      onPointerUp={props.disabled ? undefined : hideHint}
      onPointerCancel={props.disabled ? undefined : hideHint}
      onFocus={props.disabled ? undefined : showHint}
      onBlur={props.disabled ? undefined : hideHint}
    >
      <UiIcon name={props.icon} size={22} />
      <span>{props.label}</span>
      {props.dot ? <i className="rb__dot" data-testid={props.dotTestId} /> : null}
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
