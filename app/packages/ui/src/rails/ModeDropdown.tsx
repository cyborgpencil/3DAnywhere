import type { ReactElement } from 'react';
import { MODE_OPTIONS } from './modeDropdownModel';
import { ModeDropdownMenu } from './ModeDropdownMenu';
import { useModeDropdown, type ModeDropdownDeps } from './useModeDropdown';

export type ModeDropdownProps = ModeDropdownDeps;

/** Left-rail Mode drop-down (Sketch, Part, Mesh) with Alt+1/2/3 shortcuts; frames in design/mode-dropdown. */
export function ModeDropdown(props: ModeDropdownProps): ReactElement {
  const dd = useModeDropdown(props);
  const current = MODE_OPTIONS.find((o) => o.id === props.uiMode) ?? MODE_OPTIONS[0];
  return (
    <div className="rail-mode-dd" ref={dd.rootRef}>
      <span className="rail-mode-dd__label" id="rail-mode-label">
        Mode
      </span>
      <button
        ref={dd.triggerRef}
        type="button"
        className={`rail-mode-dd__btn${dd.open ? ' rail-mode-dd__btn--open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={dd.open}
        aria-labelledby="rail-mode-label rail-mode-value"
        data-tooltip={`Mode: ${current?.label ?? ''}`}
        data-testid="mode-dropdown"
        onClick={dd.toggle}
        onKeyDown={dd.onTriggerKey}
        onPointerEnter={() => props.onButtonHint?.('Mode')}
        onPointerLeave={() => props.onButtonHint?.(null)}
      >
        <span id="rail-mode-value">{current?.label}</span>
        <span className="rail-mode-dd__caret" aria-hidden="true" />
      </button>
      {dd.open ? (
        <ModeDropdownMenu
          uiMode={props.uiMode}
          highlight={dd.highlight}
          pos={dd.pos}
          itemRefs={dd.itemRefs}
          onKeyDown={dd.onMenuKey}
          onChoose={dd.choose}
        />
      ) : null}
    </div>
  );
}
