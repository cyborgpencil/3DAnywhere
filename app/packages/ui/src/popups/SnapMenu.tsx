import { useEffect, useRef, type ReactElement } from 'react';
import { formatLength, type DisplayUnit } from '@3da/core';
import { useAnchoredSnapMenu } from './snapMenuAnchor';
import { UiIcon } from '../components/Icons';
import type { NumberPadKey } from '../numberpad';
import { FieldKeypadButton } from './DialogControls';
import { handleDialogFieldKeyDown, useDialogAutoFocus, useOutsideClickClose } from './dialogHooks';
import { SNAP_TYPE_LIST, type SnapTypeEntry } from './snapTypes';
import './popups.css';

export type SnapMenuProps = {
  readonly enabled: boolean;
  readonly gridSizeMm: number;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly displayPrecision?: number | undefined;
  readonly types: Readonly<Record<SnapTypeEntry['key'], boolean>>;
  readonly editingGridSize: boolean;
  readonly gridSizeBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey?: ((key: NumberPadKey) => void) | undefined;
  readonly onPadNext?: (() => void) | undefined;
  readonly onPadDone?: (() => void) | undefined;
  readonly onToggleMaster: () => void;
  readonly onToggleType: (key: SnapTypeEntry['key']) => void;
  readonly onEditGridSize: () => void;
  readonly onClose?: (() => void) | undefined;
};

function formatSnapGridValue(
  gridSizeMm: number,
  displayUnit: DisplayUnit,
  displayPrecision?: number,
): string {
  if (displayUnit === 'mm' && Number.isInteger(gridSizeMm)) {
    return String(gridSizeMm);
  }
  return formatLength(
    gridSizeMm,
    displayUnit,
    displayPrecision !== undefined
      ? { precision: displayPrecision, includeUnit: false }
      : { includeUnit: false },
  );
}

function SnapGridSizeControl({
  gridSizeMm,
  displayUnit,
  displayPrecision,
  editingGridSize,
  gridSizeBuffer,
  showKeypadButton,
  padVisible,
  onTogglePad,
  onPadKey,
  onPadNext,
  onPadDone,
  onEditGridSize,
}: {
  readonly gridSizeMm: number;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingGridSize: boolean;
  readonly gridSizeBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey?: ((key: NumberPadKey) => void) | undefined;
  readonly onPadNext?: (() => void) | undefined;
  readonly onPadDone?: (() => void) | undefined;
  readonly onEditGridSize: () => void;
}): ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editingGridSize && !padVisible) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [editingGridSize, padVisible]);

  if (!editingGridSize) {
    const formatted = formatSnapGridValue(gridSizeMm, displayUnit, displayPrecision);
    return (
      <button
        type="button"
        className="snapm__gs"
        onClick={onEditGridSize}
        data-testid="snap-grid-size"
      >
        {formatted}
        <span>{displayUnit}</span>
      </button>
    );
  }
  return (
    <div className="snapm__gs-ctrl">
      <div className="snapm__gs snapm__gs--active" data-testid="snap-grid-size">
        <input
          ref={inputRef}
          type="text"
          inputMode="none"
          className="dlg-field__input snapm__gs-input"
          aria-label="Grid size"
          value={gridSizeBuffer}
          autoFocus
          onChange={() => undefined}
          onKeyDown={(e) => {
            if (!onPadKey || !onPadNext || !onPadDone) return;
            handleDialogFieldKeyDown(e, onPadKey, onPadNext, onPadDone);
          }}
          data-testid="snap-grid-size-input"
        />
        <span>{displayUnit}</span>
      </div>
      {showKeypadButton && onTogglePad ? (
        <FieldKeypadButton padVisible={Boolean(padVisible)} onTogglePad={onTogglePad} />
      ) : null}
    </div>
  );
}

function SnapTypeRow({
  entry,
  checked,
  props,
}: {
  readonly entry: SnapTypeEntry;
  readonly checked: boolean;
  readonly props: SnapMenuProps;
}): ReactElement {
  return (
    <div className="snapm__row">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        className={`snapm__check-btn${checked ? '' : ' snapm__check-btn--off'}`}
        onClick={() => {
          props.onToggleType(entry.key);
        }}
        data-testid={`snap-type-${entry.key}`}
      >
        <span className={`snapm__cb${checked ? ' snapm__cb--on' : ''}`}>
          {checked ? <UiIcon name="check" size={13} color="#00231f" strokeWidth={3} /> : null}
        </span>
        <span>{entry.label}</span>
      </button>

      {entry.key === 'grid' ? (
        <SnapGridSizeControl
          gridSizeMm={props.gridSizeMm}
          displayUnit={props.displayUnit ?? 'mm'}
          displayPrecision={props.displayPrecision}
          editingGridSize={props.editingGridSize}
          gridSizeBuffer={props.gridSizeBuffer}
          showKeypadButton={props.showKeypadButton}
          padVisible={props.padVisible}
          onTogglePad={props.onTogglePad}
          onPadKey={props.onPadKey}
          onPadNext={props.onPadNext}
          onPadDone={props.onPadDone}
          onEditGridSize={props.onEditGridSize}
        />
      ) : null}
    </div>
  );
}

/** Snapping menu anchored to the Snap button on the right rail (design/DESIGN.md §6). */
export function SnapMenu(props: SnapMenuProps): ReactElement {
  const { enabled, types, onToggleMaster, onClose } = props;
  const menuRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(menuRef);
  useOutsideClickClose(menuRef, true, onClose, ['rail-snap', 'number-pad']);
  useAnchoredSnapMenu(menuRef);
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="snapm"
      aria-label="Snapping settings"
      data-testid="snap-menu"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onClose) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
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
        {onClose ? (
          <button
            type="button"
            className="morem__close"
            aria-label="Close snapping menu"
            data-tooltip="Close (Esc)"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={onClose}
            data-testid="snap-menu-close"
          >
            <UiIcon name="x" size={13} />
          </button>
        ) : null}
      </div>

      {SNAP_TYPE_LIST.map((entry) => (
        <SnapTypeRow key={entry.key} entry={entry} checked={types[entry.key]} props={props} />
      ))}

      <div className="snapm__ft">
        Snap targets light up green while you draw. Each type toggles on its own; the switch turns
        all snapping off.
      </div>
    </section>
  );
}
