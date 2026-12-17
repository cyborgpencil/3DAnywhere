import { useEffect, useRef, useState, type ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import { useSelectOptionsPublisher } from '../model/selectOptionsHost';
import { useOutsideClickClose } from '../popups/dialogHooks';
import './rails.css';

export type SelectToolKind = 'click' | 'box' | 'circle' | 'lasso' | 'paint';

export type SelectModifierOp = 'replace' | 'add' | 'subtract';

export const SELECT_TOOL_ITEMS: readonly {
  readonly kind: SelectToolKind;
  readonly label: string;
  readonly icon: UiIconName;
  readonly hint: string;
}[] = [
  { kind: 'click', label: 'Click', icon: 'select', hint: 'Tap or click to select' },
  { kind: 'box', label: 'Box', icon: 'rect', hint: 'Window / crossing box select' },
  { kind: 'circle', label: 'Circle', icon: 'circle', hint: 'Circular region select' },
  { kind: 'lasso', label: 'Lasso', icon: 'lasso', hint: 'Freehand lasso select' },
  { kind: 'paint', label: 'Paint', icon: 'node', hint: 'Paint-brush stroke select' },
];

export const SELECT_MODIFIER_ITEMS: readonly {
  readonly op: SelectModifierOp;
  readonly label: string;
}[] = [
  { op: 'replace', label: 'Replace' },
  { op: 'add', label: 'Add' },
  { op: 'subtract', label: 'Subtract' },
];

export type SelectToolPopupProps = {
  readonly toolKind: SelectToolKind;
  readonly modifierOp: SelectModifierOp;
  readonly anchorTopPx?: number | undefined;
  readonly onSelectToolKind: (kind: SelectToolKind) => void;
  readonly onChangeModifierOp: (op: SelectModifierOp) => void;
  readonly onClose: () => void;
};

/** Publishes the menu's options slot so the screen's `SelectionBar` can render into it. */
function useSelectOptionsSlot(onClose: () => void): {
  readonly hasHost: boolean;
  readonly setSlot: (el: HTMLElement | null) => void;
} {
  const publish = useSelectOptionsPublisher();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!publish || !slot) return undefined;
    publish({
      slot,
      close: () => {
        onCloseRef.current();
      },
    });
    return () => {
      publish(null);
    };
  }, [publish, slot]);
  return { hasHost: publish !== null, setSlot };
}

/** Escape closes the menu before anything else sees the key. */
function useEscapeClose(onClose: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);
}

/**
 * Right-rail Select click+hold menu: Click, Box, Circle, Lasso, Paint, touch Replace/Add/Subtract,
 * and (in Part mode) the Select options Auto, Body, Vertex, Edge, Face, X-ray and Multi, which the
 * screen's `SelectionBar` renders into the slot at the bottom.
 */
export function SelectToolPopup(props: SelectToolPopupProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);
  useOutsideClickClose(menuRef, true, props.onClose, ['rail-select']);
  const options = useSelectOptionsSlot(props.onClose);
  useEscapeClose(props.onClose);
  const top = props.anchorTopPx ?? 18;
  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Select tools"
      data-testid="select-tool-popup"
      className="rail-flyout__menu select-popup"
      style={{
        top,
        right: 'calc(var(--rail-w) + 22px)',
        maxHeight: `calc(100dvh - ${String(top)}px - 8px)`,
        overflowY: 'auto',
      }}
    >
      {SELECT_TOOL_ITEMS.map((item) => {
        const active = item.kind === props.toolKind;
        return (
          <button
            key={item.kind}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            className={`rail-flyout__item select-popup__item${active ? ' rail-flyout__item--on' : ''}`}
            data-testid={`select-tool-${item.kind}`}
            data-tooltip={item.hint}
            onClick={() => {
              props.onSelectToolKind(item.kind);
              props.onClose();
            }}
          >
            <UiIcon name={item.icon} size={16} />
            <span>{item.label}</span>
          </button>
        );
      })}
      <div className="select-popup__hd">MODE</div>
      <div className="select-popup__ops" role="group" aria-label="Selection modifier">
        {SELECT_MODIFIER_ITEMS.map((item) => {
          const active = item.op === props.modifierOp;
          return (
            <button
              key={item.op}
              type="button"
              aria-pressed={active}
              className={`select-popup__op${active ? ' select-popup__op--on' : ''}`}
              data-testid={`select-op-${item.op}`}
              onClick={() => {
                props.onChangeModifierOp(item.op);
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {options.hasHost ? (
        <div
          ref={options.setSlot}
          className="select-popup__options"
          data-testid="select-options-slot"
        />
      ) : null}
    </div>
  );
}
