import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';

export type ModifyFlyoutProps = {
  readonly offsetOpen?: boolean | undefined;
  readonly hatchOpen: boolean;
  readonly strokeOutlineOpen?: boolean | undefined;
  readonly combineRegionsOpen?: boolean | undefined;
  readonly onSelectOffset?: (() => void) | undefined;
  readonly onSelectHatch: () => void;
  readonly onSelectStrokeOutline?: (() => void) | undefined;
  readonly onSelectCombineRegions?: (() => void) | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

type FlyoutEntry = {
  readonly key: string;
  readonly label: string;
  readonly icon: UiIconName;
  readonly testId: string;
  readonly active: boolean;
  readonly onChoose: () => void;
};

function useFlyoutState(
  onSelectHatch: () => void,
  onSelectOffset?: () => void,
  onSelectStrokeOutline?: () => void,
  onSelectCombineRegions?: () => void,
  onButtonHint?: (hint: string | null) => void,
) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 82, top: 398 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[0]?.focus();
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

  const choose = useCallback(
    (cb?: () => void) => {
      setOpen(false);
      onButtonHint?.(null);
      cb?.();
    },
    [onButtonHint],
  );

  return {
    open,
    pos,
    rootRef,
    triggerRef,
    itemRefs,
    openMenu,
    closeMenu,
    chooseOffset: useCallback(() => {
      choose(onSelectOffset);
    }, [choose, onSelectOffset]),
    chooseHatch: useCallback(() => {
      choose(onSelectHatch);
    }, [choose, onSelectHatch]),
    chooseStrokeOutline: useCallback(() => {
      choose(onSelectStrokeOutline);
    }, [choose, onSelectStrokeOutline]),
    chooseCombineRegions: useCallback(() => {
      choose(onSelectCombineRegions);
    }, [choose, onSelectCombineRegions]),
  };
}

function ModifyFlyoutMenu(props: {
  readonly pos: { readonly left: number; readonly top: number };
  readonly entries: readonly FlyoutEntry[];
  readonly itemRefs: { readonly current: (HTMLButtonElement | null)[] };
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
    const items = props.itemRefs.current
      .slice(0, props.entries.length)
      .filter((el): el is HTMLButtonElement => el !== null);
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
      {props.entries.map((entry, idx) => (
        <button
          key={entry.key}
          ref={(el) => {
            props.itemRefs.current[idx] = el;
          }}
          type="button"
          role="menuitem"
          className={`rail-flyout__item${entry.active ? ' rail-flyout__item--on' : ''}`}
          data-testid={entry.testId}
          onClick={entry.onChoose}
        >
          <UiIcon name={entry.icon} size={18} />
          <span>{entry.label}</span>
        </button>
      ))}
    </div>
  );
}

function buildModifyFlyoutEntries(
  props: ModifyFlyoutProps,
  fly: ReturnType<typeof useFlyoutState>,
): FlyoutEntry[] {
  const entries: FlyoutEntry[] = [];
  if (props.onSelectOffset) {
    entries.push({
      key: 'offset',
      label: 'Offset',
      icon: 'modify',
      testId: 'modify-offset',
      active: Boolean(props.offsetOpen),
      onChoose: fly.chooseOffset,
    });
  }
  entries.push({
    key: 'hatch',
    label: 'Hatch fill',
    icon: 'hatch',
    testId: 'modify-hatch',
    active: props.hatchOpen,
    onChoose: fly.chooseHatch,
  });
  if (props.onSelectStrokeOutline) {
    entries.push({
      key: 'stroke-outline',
      label: 'Stroke to outline',
      icon: 'strokeOutline',
      testId: 'modify-stroke-outline',
      active: Boolean(props.strokeOutlineOpen),
      onChoose: fly.chooseStrokeOutline,
    });
  }
  if (props.onSelectCombineRegions) {
    entries.push({
      key: 'combine-regions',
      label: 'Combine regions',
      icon: 'boolean',
      testId: 'modify-combine-regions',
      active: Boolean(props.combineRegionsOpen),
      onChoose: fly.chooseCombineRegions,
    });
  }
  return entries;
}

/** Sketch left-rail Modify button with flyout menu listing built Modify/artwork tools. */
export function ModifyFlyout(props: ModifyFlyoutProps): ReactElement {
  const {
    offsetOpen = false,
    hatchOpen,
    strokeOutlineOpen = false,
    combineRegionsOpen = false,
    onSelectOffset,
    onSelectHatch,
    onSelectStrokeOutline,
    onSelectCombineRegions,
    onButtonHint,
  } = props;
  const fly = useFlyoutState(
    onSelectHatch,
    onSelectOffset,
    onSelectStrokeOutline,
    onSelectCombineRegions,
    onButtonHint,
  );
  const showHint = (): void => {
    onButtonHint?.('Modify');
  };
  const hideHint = (): void => {
    onButtonHint?.(null);
  };
  const entries = buildModifyFlyoutEntries(props, fly);

  return (
    <div className="rb-slot" ref={fly.rootRef}>
      <button
        ref={fly.triggerRef}
        type="button"
        className={`rb${fly.open || offsetOpen || hatchOpen || strokeOutlineOpen || combineRegionsOpen ? ' rb--active' : ''}`}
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
          entries={entries}
          itemRefs={fly.itemRefs}
          onClose={fly.closeMenu}
        />
      ) : null}
    </div>
  );
}
