import { useRef, type ReactElement } from 'react';
import { UiIcon } from '../components/Icons';
import { useDialogAutoFocus } from './dialogHooks';
import { SNAP_TYPE_LIST, type SnapTypeEntry } from './snapTypes';
import './popups.css';

export type SnapMenuProps = {
  readonly enabled: boolean;
  readonly gridSizeMm: number;
  readonly types: Readonly<Record<SnapTypeEntry['key'], boolean>>;
  readonly editingGridSize: boolean;
  readonly gridSizeBuffer: string;
  readonly onToggleMaster: () => void;
  readonly onToggleType: (key: SnapTypeEntry['key']) => void;
  readonly onEditGridSize: () => void;
};

/** Lower-left snapping menu matching design/DESIGN.md §6 and sketch-01.png. */
export function SnapMenu({
  enabled,
  gridSizeMm,
  types,
  editingGridSize,
  gridSizeBuffer,
  onToggleMaster,
  onToggleType,
  onEditGridSize,
}: SnapMenuProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(menuRef);
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="snapm"
      aria-label="Snapping settings"
      data-testid="snap-menu"
    >
      <div className="snapm__hd">
        <UiIcon name="grid" size={16} color="#1fd1c1" />
        <span>Snapping</span>
        <span className={`snapm__status${enabled ? '' : ' snapm__status--off'}`}>
          {enabled ? 'ON' : 'OFF'}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Toggle snapping"
          className={`snapm__switch${enabled ? '' : ' snapm__switch--off'}`}
          onClick={onToggleMaster}
          data-testid="snap-master-toggle"
        />
      </div>

      {SNAP_TYPE_LIST.map((entry) => {
        const checked = types[entry.key];
        return (
          <div key={entry.key} className="snapm__row">
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              className={`snapm__check-btn${checked ? '' : ' snapm__check-btn--off'}`}
              onClick={() => {
                onToggleType(entry.key);
              }}
              data-testid={`snap-type-${entry.key}`}
            >
              <span className={`snapm__cb${checked ? ' snapm__cb--on' : ''}`}>
                {checked ? <UiIcon name="check" size={13} color="#00231f" strokeWidth={3} /> : null}
              </span>
              <span>{entry.label}</span>
            </button>

            {entry.key === 'grid' ? (
              <button
                type="button"
                className={`snapm__gs${editingGridSize ? ' snapm__gs--active' : ''}`}
                onClick={onEditGridSize}
                data-testid="snap-grid-size"
              >
                {editingGridSize ? gridSizeBuffer || '0' : String(gridSizeMm)}
                <span>mm</span>
              </button>
            ) : null}
          </div>
        );
      })}

      <div className="snapm__ft">
        Snap targets light up green while you draw. Each type toggles on its own; the switch turns
        all snapping off.
      </div>
    </section>
  );
}
