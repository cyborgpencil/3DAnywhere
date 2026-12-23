import type { KeyboardEvent, RefObject, ReactElement } from 'react';
import { MODE_OPTIONS, type ModeId, type ModeOption } from './modeDropdownModel';

export type ModeDropdownMenuProps = {
  readonly uiMode: ModeId;
  readonly modes?: readonly ModeOption[] | undefined;
  readonly highlight: number;
  readonly pos: { readonly left: number; readonly top: number };
  readonly itemRefs: RefObject<(HTMLButtonElement | null)[]>;
  readonly onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  readonly onChoose: (id: ModeId) => void;
};

/** Open Mode menu populated from enabled mode options with shortcuts. */
export function ModeDropdownMenu(props: ModeDropdownMenuProps): ReactElement {
  const options = props.modes && props.modes.length > 0 ? props.modes : MODE_OPTIONS;
  return (
    <div
      className="rail-mode-dd__menu"
      role="menu"
      aria-label="Mode"
      data-testid="mode-menu"
      style={{ left: props.pos.left, top: props.pos.top }}
      onKeyDown={props.onKeyDown}
    >
      {options.map((o, i) => {
        const on = o.id === props.uiMode;
        const disabled = Boolean(o.disabledReason);
        return (
          <button
            key={o.id}
            ref={(el) => {
              props.itemRefs.current[i] = el;
            }}
            type="button"
            role="menuitemradio"
            aria-checked={on}
            aria-disabled={disabled}
            tabIndex={i === props.highlight ? 0 : -1}
            className={`rail-mode-dd__item${on ? ' rail-mode-dd__item--on' : ''}${disabled ? ' rail-mode-dd__item--off' : ''}`}
            title={
              o.disabledReason ??
              (o.shortcut ? `${o.label} mode (${o.shortcut})` : `${o.label} mode`)
            }
            data-testid={`mode-${o.id}`}
            onClick={() => {
              if (!disabled) props.onChoose(o.id);
            }}
          >
            <span className="rail-mode-dd__check" aria-hidden="true">
              {on ? '✓' : ''}
            </span>
            <span className="rail-mode-dd__name">{o.label}</span>
            {disabled ? <span className="rail-mode-dd__soon">Coming soon</span> : null}
            {o.shortcut ? <kbd className="rail-mode-dd__kbd">{o.shortcut}</kbd> : null}
          </button>
        );
      })}
    </div>
  );
}
