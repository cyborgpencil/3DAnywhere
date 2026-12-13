import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';

export type RailFlyoutItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly shortcut?: string | undefined;
  readonly testId: string;
  readonly active: boolean;
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onChoose: () => void;
};

export type RailFlyoutProps = {
  readonly testId: string;
  readonly menuTestId: string;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly tooltip: string;
  readonly icon: UiIconName;
  readonly items: readonly RailFlyoutItem[];
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function useRailFlyoutState(onButtonHint?: (hint: string | null) => void) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 82, top: 398 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current.find((el) => el !== null && !el.disabled)?.focus();
    const onDown = (e: PointerEvent): void => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const menuRect = menuRef.current.getBoundingClientRect();
    if (menuRect.height <= 0) return;
    const railRect = rootRef.current?.closest('nav')?.getBoundingClientRect();
    if (!railRect || railRect.bottom <= 0) return;
    const maxTop = Math.max(10, railRect.bottom - menuRect.height);
    if (pos.top > maxTop) {
      setPos((prev) => (prev.top > maxTop ? { ...prev, top: Math.round(maxTop) } : prev));
    }
  }, [open, pos.top]);

  const openMenu = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setPos({ left: rect.right + 8, top: rect.top });
    setOpen(true);
  }, []);

  const closeMenu = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const choose = useCallback(
    (item: RailFlyoutItem) => {
      if (item.disabled) return;
      setOpen(false);
      onButtonHint?.(null);
      item.onChoose();
    },
    [onButtonHint],
  );

  return { open, pos, rootRef, triggerRef, menuRef, itemRefs, openMenu, closeMenu, choose };
}

function RailFlyoutMenu(props: {
  readonly ariaLabel: string;
  readonly menuTestId: string;
  readonly menuRef: { readonly current: HTMLDivElement | null };
  readonly pos: { readonly left: number; readonly top: number };
  readonly items: readonly RailFlyoutItem[];
  readonly itemRefs: { readonly current: (HTMLButtonElement | null)[] };
  readonly onChoose: (item: RailFlyoutItem) => void;
  readonly onClose: (refocus: boolean) => void;
}): ReactElement {
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.onClose(true);
      return;
    }
    if (e.key === 'Tab') {
      props.onClose(false);
      return;
    }
    const enabled = props.itemRefs.current
      .slice(0, props.items.length)
      .filter((el): el is HTMLButtonElement => el !== null && !el.disabled);
    if (enabled.length <= 1) return;
    const idx = enabled.indexOf(e.target as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      enabled[(idx + 1) % enabled.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      enabled[(idx - 1 + enabled.length) % enabled.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      enabled[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      enabled[enabled.length - 1]?.focus();
    }
  };

  return (
    <div
      ref={props.menuRef}
      className="rail-flyout__menu"
      role="menu"
      aria-label={props.ariaLabel}
      data-testid={props.menuTestId}
      style={{ left: props.pos.left, top: props.pos.top }}
      onKeyDown={onMenuKey}
    >
      {props.items.map((item, idx) => (
        <button
          key={item.id}
          ref={(el) => {
            props.itemRefs.current[idx] = el;
          }}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          className={`rail-flyout__item${item.active ? ' rail-flyout__item--on' : ''}`}
          data-tooltip={item.tooltip}
          data-testid={item.testId}
          onClick={() => {
            props.onChoose(item);
          }}
        >
          <UiIcon name={item.icon} size={18} />
          <span>{item.label}</span>
          {item.shortcut ? <kbd className="rail-flyout__kbd">{item.shortcut}</kbd> : null}
        </button>
      ))}
    </div>
  );
}

/** Generic left-rail flyout button with menu, keyboard nav, and 44 px touch targets. */
export function RailFlyout(props: RailFlyoutProps): ReactElement | null {
  const { items, onButtonHint } = props;
  const fly = useRailFlyoutState(onButtonHint);
  if (items.length === 0) return null;

  const anyActive = items.some((item) => item.active);
  const showHint = (): void => {
    onButtonHint?.(props.tooltip);
  };
  const hideHint = (): void => {
    onButtonHint?.(null);
  };

  return (
    <div className="rb-slot" ref={fly.rootRef}>
      <button
        ref={fly.triggerRef}
        type="button"
        className={`rb${fly.open || anyActive ? ' rb--active' : ''}`}
        data-testid={props.testId}
        data-tooltip={props.tooltip}
        aria-label={props.ariaLabel ?? props.label}
        aria-haspopup="menu"
        aria-expanded={fly.open}
        onClick={() => {
          hideHint();
          if (fly.open) fly.closeMenu(false);
          else fly.openMenu();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            fly.openMenu();
          }
        }}
        onPointerEnter={showHint}
        onPointerLeave={hideHint}
        onPointerDown={showHint}
        onPointerUp={hideHint}
        onPointerCancel={hideHint}
        onFocus={showHint}
        onBlur={hideHint}
      >
        <UiIcon name={props.icon} size={22} />
        <span>{props.label}</span>
        <i className="rb__flyout-corner" aria-hidden="true" />
      </button>
      {fly.open ? (
        <RailFlyoutMenu
          ariaLabel={props.ariaLabel ?? props.label}
          menuTestId={props.menuTestId}
          menuRef={fly.menuRef}
          pos={fly.pos}
          items={items}
          itemRefs={fly.itemRefs}
          onChoose={fly.choose}
          onClose={fly.closeMenu}
        />
      ) : null}
    </div>
  );
}
