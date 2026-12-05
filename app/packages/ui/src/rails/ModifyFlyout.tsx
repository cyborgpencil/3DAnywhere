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
  readonly onSelectHatch: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function useFlyoutState(onSelectHatch: () => void, onButtonHint?: (hint: string | null) => void) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 82, top: 398 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hatchItemRef = useRef<HTMLButtonElement>(null);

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

  return { open, pos, rootRef, triggerRef, hatchItemRef, openMenu, closeMenu, chooseHatch };
}

function ModifyFlyoutMenu(props: {
  readonly pos: { readonly left: number; readonly top: number };
  readonly hatchOpen: boolean;
  readonly hatchItemRef: { readonly current: HTMLButtonElement | null };
  readonly onClose: (refocus: boolean) => void;
  readonly onChooseHatch: () => void;
}): ReactElement {
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.onClose(true);
    } else if (e.key === 'Tab') {
      props.onClose(false);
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
    </div>
  );
}

/** Sketch left-rail Modify button with flyout menu listing built Modify/artwork tools. */
export function ModifyFlyout(props: ModifyFlyoutProps): ReactElement {
  const { hatchOpen, onSelectHatch, onButtonHint } = props;
  const fly = useFlyoutState(onSelectHatch, onButtonHint);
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
        className={`rb${fly.open || hatchOpen ? ' rb--active' : ''}`}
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
          hatchItemRef={fly.hatchItemRef}
          onClose={fly.closeMenu}
          onChooseHatch={fly.chooseHatch}
        />
      ) : null}
    </div>
  );
}
