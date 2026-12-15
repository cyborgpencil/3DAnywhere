import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react';
import { measureCreaseSafeShiftX } from '../shell/creaseSafeShift';
import { UiIcon } from '../components/Icons';
import type { ConstraintIconOverlay } from './CanvasOverlays';
import { CONSTRAINT_HOLD_MS, constraintSwapLabel } from './constraintGlyphs';

type HoldApi = {
  readonly start: (onHold: () => void) => void;
  readonly clear: () => void;
  readonly consumeClick: () => boolean;
};

/** Hold timer for glyphs: fires after CONSTRAINT_HOLD_MS and swallows the click that follows. */
function useHold(): HoldApi {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppress = useRef(false);
  const clear = (): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return {
    start: (onHold) => {
      suppress.current = false;
      clear();
      timer.current = setTimeout(() => {
        timer.current = null;
        suppress.current = true;
        onHold();
      }, CONSTRAINT_HOLD_MS);
    },
    clear,
    consumeClick: () => {
      const was = suppress.current;
      suppress.current = false;
      return was;
    },
  };
}

function GlyphButton(props: {
  readonly ic: ConstraintIconOverlay;
  readonly hold: HoldApi;
  readonly onOpenMenu: (ic: ConstraintIconOverlay) => void;
  readonly onTap: (ic: ConstraintIconOverlay) => void;
  readonly registerRef?: ((el: HTMLElement | null) => void) | undefined;
}): ReactElement {
  const { ic, hold } = props;
  const interactive = ic.interactive !== false;
  return (
    <button
      ref={props.registerRef}
      type="button"
      className={`ci${ic.selected ? ' ci--selected' : ''}${ic.blocked ? ' ci--blocked' : ''}${interactive ? ' ci--interactive' : ''}`}
      style={{ left: `${ic.posPx.x.toFixed(1)}px`, top: `${ic.posPx.y.toFixed(1)}px` }}
      aria-label={ic.description}
      aria-pressed={ic.selected}
      data-tooltip={ic.description}
      data-blocked={ic.blocked ? 'true' : undefined}
      tabIndex={interactive ? 0 : -1}
      onPointerDown={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        hold.start(() => {
          props.onOpenMenu(ic);
        });
      }}
      onPointerUp={hold.clear}
      onPointerLeave={hold.clear}
      onPointerCancel={hold.clear}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!interactive) return;
        hold.clear();
        props.onOpenMenu(ic);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!interactive || hold.consumeClick()) return;
        props.onTap(ic);
      }}
      data-testid={`constraint-icon-${ic.id}`}
      data-constraint-kind={ic.kind}
    >
      {ic.glyph}
    </button>
  );
}

function GlyphMenu(props: {
  readonly selected: ConstraintIconOverlay;
  readonly onDelete?: (() => void) | undefined;
  readonly onSwap?: (() => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { selected } = props;
  const swapLabel = constraintSwapLabel(selected.kind);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [shiftX, setShiftX] = useState(0);
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    // Inner screen: keep the hold menu off the fold crease and the rails.
    el.style.setProperty('--cb2-shift-x', '0px');
    setShiftX(measureCreaseSafeShiftX(el));
  }, [selected.posPx.x, selected.posPx.y, selected.id]);
  return (
    <div
      ref={menuRef}
      className="cb2 cb2--menu"
      style={
        {
          left: `${selected.posPx.x.toFixed(1)}px`,
          top: `${selected.posPx.y.toFixed(1)}px`,
          '--cb2-shift-x': `${String(shiftX)}px`,
        } as CSSProperties
      }
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      data-testid="constraint-delete-bubble"
    >
      <span>{selected.description}</span>
      <div className="cb2__row">
        {swapLabel && props.onSwap ? (
          <button
            type="button"
            className="cb2__swap"
            onClick={(e) => {
              e.stopPropagation();
              props.onClose();
              props.onSwap?.();
            }}
            data-testid="constraint-swap-btn"
          >
            <span>{swapLabel}</span>
          </button>
        ) : null}
        <button
          type="button"
          className="cb2__del"
          onClick={(e) => {
            e.stopPropagation();
            props.onClose();
            props.onDelete?.();
          }}
          data-testid="constraint-delete-btn"
        >
          <UiIcon name="x" size={13} color="#ffffff" strokeWidth={2.6} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Constraint glyphs (DESIGN.md §8): tap selects (the hint names it); hold, or right-click, opens
 * Delete and Swap. Glyphs that are not interactive (Dimension tool active) ignore taps.
 */
export function ConstraintIcons(props: {
  readonly icons: readonly ConstraintIconOverlay[] | undefined;
  readonly onTapIcon?: ((id: string) => void) | undefined;
  readonly onDeleteSelected?: (() => void) | undefined;
  readonly onSwapSelected?: (() => void) | undefined;
  readonly registerRef?: ((id: string, el: HTMLElement | null) => void) | undefined;
}): ReactElement | null {
  const { icons, onTapIcon, registerRef } = props;
  const [menuId, setMenuId] = useState<string | null>(null);
  const hold = useHold();
  if (!icons || icons.length === 0) {
    return null;
  }
  const selected = icons.find((ic) => ic.selected) ?? null;
  const openMenu = (ic: ConstraintIconOverlay): void => {
    if (!ic.selected) onTapIcon?.(ic.id);
    setMenuId(ic.id);
  };
  const tap = (ic: ConstraintIconOverlay): void => {
    setMenuId(null);
    onTapIcon?.(ic.id);
  };
  return (
    <>
      {icons.map((ic) => (
        <GlyphButton
          key={ic.id}
          ic={ic}
          hold={hold}
          onOpenMenu={openMenu}
          onTap={tap}
          registerRef={
            registerRef
              ? (el) => {
                  registerRef(ic.id, el);
                }
              : undefined
          }
        />
      ))}
      {selected && menuId === selected.id ? (
        <GlyphMenu
          selected={selected}
          onDelete={props.onDeleteSelected}
          onSwap={props.onSwapSelected}
          onClose={() => {
            setMenuId(null);
          }}
        />
      ) : null}
    </>
  );
}
