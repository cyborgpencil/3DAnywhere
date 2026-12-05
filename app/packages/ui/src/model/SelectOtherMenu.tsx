import { useEffect, useRef, type ReactElement } from 'react';
import './model-chrome.css';

export type SelectOtherRow = {
  readonly key: string;
  readonly label: string;
  /** `ghost` for an object drawn faint by the mode view, `editing` for the open sketch. */
  readonly tag?: 'ghost' | 'editing' | undefined;
};

export type SelectOtherMenuProps = {
  /** Canvas-local anchor (the pointer position the menu was opened at). */
  readonly position: { readonly x: number; readonly y: number };
  readonly viewport: { readonly width: number; readonly height: number };
  readonly rows: readonly SelectOtherRow[];
  readonly activeIndex: number;
  readonly onActive: (index: number) => void;
  readonly onPick: (index: number) => void;
  readonly onClose: () => void;
};

const MENU_WIDTH = 240;
const ROW_HEIGHT = 36;

function useSelectOtherKeys(props: SelectOtherMenuProps): void {
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const p = latest.current;
      const last = p.rows.length - 1;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        p.onActive(
          p.activeIndex + step < 0 ? last : p.activeIndex + step > last ? 0 : p.activeIndex + step,
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        p.onPick(p.activeIndex);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        p.onClose();
      }
    };
    const onOutside = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-testid="select-other-menu"]')) return;
      latest.current.onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onOutside, true);
    };
  }, []);
}

/**
 * Select other (frame `mt-13`): everything under the pointer, objects in the active mode
 * first, then ghosts front to back. Up / Down cycle (each row lights its object), Enter or a
 * click picks, Esc or a click elsewhere closes. Opened from the canvas context menu
 * (right-click, or long-press on touch).
 */
export function SelectOtherMenu(props: SelectOtherMenuProps): ReactElement {
  useSelectOtherKeys(props);
  const height = props.rows.length * ROW_HEIGHT + 34;
  const left = Math.max(8, Math.min(props.position.x + 16, props.viewport.width - MENU_WIDTH - 8));
  const top = Math.max(8, Math.min(props.position.y - 8, props.viewport.height - height - 8));
  return (
    <div
      className="select-other"
      role="listbox"
      aria-label="Select other"
      data-testid="select-other-menu"
      style={{ left, top, width: MENU_WIDTH }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      <div className="select-other__title">Select other · ↑ ↓ cycle</div>
      {props.rows.map((row, index) => (
        <button
          key={row.key}
          type="button"
          role="option"
          aria-selected={index === props.activeIndex}
          className={`select-other__row${index === props.activeIndex ? ' is-active' : ''}`}
          data-testid={`select-other-row-${String(index)}`}
          onPointerEnter={() => {
            props.onActive(index);
          }}
          onClick={() => {
            props.onPick(index);
          }}
        >
          <span className="select-other__name">{row.label}</span>
          {row.tag ? <span className="select-other__tag">{row.tag}</span> : null}
        </button>
      ))}
    </div>
  );
}

export type PickChipViewProps = {
  readonly x: number;
  readonly y: number;
  readonly text: string;
};

/** The label that follows the pointer (or sits above a held finger) over a lit element. */
export function PickChipView(props: PickChipViewProps): ReactElement {
  return (
    <div className="pick-chip" data-testid="pick-chip" style={{ left: props.x, top: props.y }}>
      {props.text}
    </div>
  );
}
