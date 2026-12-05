import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { UiIcon } from '../components/Icons';

export type ModifyFlyoutProps = {
  readonly hatchOpen: boolean;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly onSelectHatch: () => void;
  readonly onSelectStrokeOutline?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function useFlyoutState(
  onSelectHatch: () => void,
  onSelectStrokeOutline?: () => void,
  onButtonHint?: (hint: string | null) => void,
) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 82, top: 398 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hatchItemRef = useRef<HTMLButtonElement>(null);
  const strokeOutlineItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    hatchItemRef.current?.focus();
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

  const openMenu = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setPos({ left: rect.right + 8, top: rect.top });
    setOpen(true);
  }, []);

  const closeMenu = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const chooseHatch = useCallback(() => {
    setOpen(false);
    onButtonHint?.(null);
    onSelectHatch();
  }, [onButtonHint, onSelectHatch]);

  const chooseStrokeOutline = useCallback(() => {
    setOpen(false);
    onButtonHint?.(null);
    onSelectStrokeOutline?.();
  }, [onButtonHint, onSelectStrokeOutline]);

  return {
    open,
    pos,
    rootRef,
    triggerRef,
    hatchItemRef,
    strokeOutlineItemRef,
    openMenu,
    closeMenu,
    chooseHatch,
    chooseStrokeOutline,
  };
}

function ModifyFlyoutMenu(props: {
  readonly pos: { readonly left: number; readonly top: number };
  readonly hatchOpen: boolean;
  readonly strokeOutlineOpen: boolean;
  readonly hasStrokeOutline: boolean;
  readonly hatchItemRef: { readonly current: HTMLButtonElement | null };
  readonly strokeOutlineItemRef: { readonly current: HTMLButtonElement | null };
  readonly onClose: (refocus: boolean) => void;
  readonly onChooseHatch: () => void;
  readonly onChooseStrokeOutline: () => void;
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
    const items = [props.hatchItemRef.current, props.strokeOutlineItemRef.current].filter(
      (el): el is HTMLButtonElement => el !== null,
    );
    if (items.length <= 1) return;
    const idx = items.indexOf(e.target as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };
  return (
    <div
      className="rail-flyout__menu"
      role="menu"
      aria-label="Modify"
      data-testid="modify-flyout"
      style={{ left: props.pos.left, top: props.pos.top }}
      onKeyDown={onMenuKey}
    >
      <button
        ref={props.hatchItemRef}
        type="button"
        role="menuitem"
        className={`rail-flyout__item${props.hatchOpen ? ' rail-flyout__item--on' : ''}`}
        data-testid="modify-hatch"
        onClick={props.onChooseHatch}
      >
        <UiIcon name="hatch" size={18} />
        <span>Hatch fill</span>
      </button>
      {props.hasStrokeOutline ? (
        <button
          ref={props.strokeOutlineItemRef}
          type="button"
          role="menuitem"
          className={`rail-flyout__item${props.strokeOutlineOpen ? ' rail-flyout__item--on' : ''}`}
          data-testid="modify-stroke-outline"
          onClick={props.onChooseStrokeOutline}
        >
          <UiIcon name="strokeOutline" size={18} />
          <span>Stroke to outline</span>
        </button>
      ) : null}
    </div>
  );
}

/** Sketch left-rail Modify button with flyout menu listing built Modify/artwork tools. */
export function ModifyFlyout(props: ModifyFlyoutProps): ReactElement {
  const {
    hatchOpen,
    strokeOutlineOpen = false,
    onSelectHatch,
    onSelectStrokeOutline,
    onButtonHint,
  } = props;
  const fly = useFlyoutState(onSelectHatch, onSelectStrokeOutline, onButtonHint);
  const showHint = (): void => {
    onButtonHint?.('Modify');
  };
  const hideHint = (): void => {
    onButtonHint?.(null);
  };
  return (
    <div className="rb-slot" ref={fly.rootRef}>
      <button
        ref={fly.triggerRef}
        type="button"
        className={`rb${fly.open || hatchOpen || strokeOutlineOpen ? ' rb--active' : ''}`}
        data-testid="rail-modify"
        data-tooltip="Modify"
        aria-label="Modify"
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
        <UiIcon name="modify" size={22} />
        <span>Modify</span>
        <i className="rb__flyout-corner" aria-hidden="true" />
      </button>
      {fly.open ? (
        <ModifyFlyoutMenu
          pos={fly.pos}
          hatchOpen={hatchOpen}
          strokeOutlineOpen={strokeOutlineOpen}
          hasStrokeOutline={Boolean(onSelectStrokeOutline)}
          hatchItemRef={fly.hatchItemRef}
          strokeOutlineItemRef={fly.strokeOutlineItemRef}
          onClose={fly.closeMenu}
          onChooseHatch={fly.chooseHatch}
          onChooseStrokeOutline={fly.chooseStrokeOutline}
        />
      ) : null}
    </div>
  );
}
