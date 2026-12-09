import type { ReactElement } from 'react';
import { type NavigationPresetId, type WorkspaceNavigation } from '@3da/core';
import { NAVIGATION_PRESETS, type NavigationBindingRow } from '@3da/input';
import './popups.css';

export type NavigationPresetsPanelProps = {
  readonly prefs: WorkspaceNavigation;
  readonly onChange: (next: WorkspaceNavigation) => void;
  readonly onClose: () => void;
};

const PRESET_ORDER: readonly NavigationPresetId[] = ['default', 'blender'];

function BindingTable({
  heading,
  rows,
}: {
  readonly heading: string;
  readonly rows: readonly NavigationBindingRow[];
}): ReactElement {
  return (
    <div className="navpresetm__sec">
      <div className="navpresetm__sec-hd">{heading}</div>
      {rows.map((row) => (
        <div key={row.action} className="navpresetm__row">
          <span className="navpresetm__act">{row.action}</span>
          <span className="navpresetm__bind">{row.binding}</span>
        </div>
      ))}
    </div>
  );
}

/** Side card opened from Settings › Navigation… (frame `spb2-13`, Default | Blender). */
export function NavigationPresetsPanel({
  prefs,
  onChange,
  onClose,
}: NavigationPresetsPanelProps): ReactElement {
  const activeSpec = NAVIGATION_PRESETS[prefs.preset];
  return (
    <section
      className="navpresetm"
      aria-label="Navigation presets"
      data-testid="navigation-presets-panel"
    >
      <div className="navpresetm__hd">
        <span className="navpresetm__title">Navigation presets</span>
        <button
          type="button"
          className="navpresetm__close"
          data-testid="nav-presets-close"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="navpresetm__seg" role="radiogroup" aria-label="Preset">
        {PRESET_ORDER.map((id) => {
          const spec = NAVIGATION_PRESETS[id];
          const active = prefs.preset === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`navpresetm__seg-btn${active ? ' navpresetm__seg-btn--on' : ''}`}
              data-testid={`nav-preset-${id}`}
              onClick={() => {
                onChange({ ...prefs, preset: id });
              }}
            >
              {spec.label}
            </button>
          );
        })}
      </div>
      <p className="navpresetm__desc">{activeSpec.summary}</p>
      <label className="navpresetm__chk">
        <input
          type="checkbox"
          data-testid="nav-emulate-3btn"
          checked={prefs.emulateThreeButtonMouse}
          onChange={(e) => {
            onChange({ ...prefs, emulateThreeButtonMouse: e.target.checked });
          }}
        />
        <span>Emulate 3-button mouse (Alt+Left)</span>
      </label>
      <label className="navpresetm__chk">
        <input
          type="checkbox"
          data-testid="nav-zoom-cursor"
          checked={prefs.zoomToCursor}
          onChange={(e) => {
            onChange({ ...prefs, zoomToCursor: e.target.checked });
          }}
        />
        <span>Zoom to cursor</span>
      </label>
      <BindingTable heading="MOUSE & KEYBOARD" rows={activeSpec.mouseKeyboardRows} />
      <BindingTable heading="TOUCH (INNER SCREEN)" rows={activeSpec.touchRows} />
    </section>
  );
}
