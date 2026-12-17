import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { UiIcon } from '../components/Icons';

export type SketchPlaneQuickId = 'XY' | 'XZ' | 'YZ';

export type SketchPlaneMenuState = {
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly activeKind: 'auto' | 'XY' | 'XZ' | 'YZ' | 'face' | 'view' | 'plane' | '3d';
  readonly hasActiveSketch: boolean;
  readonly canLookAtPlane: boolean;
  readonly canChangePlane: boolean;
  readonly onChooseAuto: () => void;
  readonly onPickOrChangePlane: () => void;
  readonly onChooseQuickPlane: (plane: SketchPlaneQuickId) => void;
  readonly onChoose3DSketch?: (() => void) | undefined;
  readonly onLookAtPlane?: (() => void) | undefined;
  readonly onFinishSketch?: (() => void) | undefined;
};

export type SketchPlaneFlyoutProps = {
  readonly menu: SketchPlaneMenuState;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const QUICK_PLANES: readonly SketchPlaneQuickId[] = ['XY', 'XZ', 'YZ'];

function usePlaneFlyoutState(onButtonHint?: (hint: string | null) => void) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 82, top: 108 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const focusableButtons = useCallback((): HTMLButtonElement[] => {
    if (!menuRef.current) return [];
    return Array.from(menuRef.current.getElementsByTagName('button')).filter(
      (btn): btn is HTMLButtonElement => !btn.disabled,
    );
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    focusableButtons()[0]?.focus();
    const onDown = (e: PointerEvent): void => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [focusableButtons, open]);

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

  const runAction = useCallback(
    (action: (() => void) | undefined) => {
      if (!action) return;
      setOpen(false);
      onButtonHint?.(null);
      action();
    },
    [onButtonHint],
  );

  return {
    open,
    pos,
    rootRef,
    triggerRef,
    menuRef,
    focusableButtons,
    openMenu,
    closeMenu,
    runAction,
  };
}

function handleMenuKeyDown(
  e: KeyboardEvent<HTMLDivElement>,
  focusableButtons: () => HTMLButtonElement[],
  onClose: (refocus: boolean) => void,
): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    onClose(true);
    return;
  }
  if (e.key === 'Tab') {
    onClose(false);
    return;
  }
  const enabled = focusableButtons();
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
}

function QuickPlanesRow(props: {
  readonly activeKind: SketchPlaneMenuState['activeKind'];
  readonly onChooseQuickPlane: (plane: SketchPlaneQuickId) => void;
  readonly onRunAction: (action: (() => void) | undefined) => void;
}): ReactElement {
  return (
    <div className="sketch-plane-flyout__quick" role="group" aria-label="Quick planes">
      {QUICK_PLANES.map((planeId) => (
        <button
          key={planeId}
          type="button"
          className={`sketch-plane-flyout__quick-btn${
            props.activeKind === planeId ? ' sketch-plane-flyout__quick-btn--on' : ''
          }`}
          data-testid={`sketch-plane-quick-${planeId.toLowerCase()}`}
          data-tooltip={`Sketch on ${planeId} plane`}
          onClick={() => {
            props.onRunAction(() => {
              props.onChooseQuickPlane(planeId);
            });
          }}
        >
          {planeId}
        </button>
      ))}
    </div>
  );
}

function ActivePlaneActions(props: {
  readonly menu: SketchPlaneMenuState;
  readonly onRunAction: (action: (() => void) | undefined) => void;
}): ReactElement | null {
  const { menu, onRunAction } = props;
  const hasLookAt = Boolean(menu.canLookAtPlane && menu.onLookAtPlane);
  if (!menu.hasActiveSketch || (!hasLookAt && !menu.onFinishSketch)) return null;
  return (
    <>
      <div className="sketch-plane-flyout__sep" role="separator" />
      {hasLookAt ? (
        <button
          type="button"
          role="menuitem"
          className="rail-flyout__item"
          data-testid="sketch-plane-look-at"
          data-tooltip="Align camera square to the active sketch plane"
          onClick={() => {
            onRunAction(menu.onLookAtPlane);
          }}
        >
          <UiIcon name="lookAt" size={18} />
          <span>Look at plane</span>
        </button>
      ) : null}
      {menu.onFinishSketch ? (
        <button
          type="button"
          role="menuitem"
          className="rail-flyout__item"
          data-testid="sketch-plane-finish"
          data-tooltip="Finish sketch & send to 2D folder"
          onClick={() => {
            onRunAction(menu.onFinishSketch);
          }}
        >
          <UiIcon name="check" size={18} />
          <span>Finish</span>
        </button>
      ) : null}
    </>
  );
}

function SketchPlaneFlyoutMenu(props: {
  readonly menu: SketchPlaneMenuState;
  readonly menuRef: { readonly current: HTMLDivElement | null };
  readonly pos: { readonly left: number; readonly top: number };
  readonly focusableButtons: () => HTMLButtonElement[];
  readonly onRunAction: (action: (() => void) | undefined) => void;
  readonly onClose: (refocus: boolean) => void;
}): ReactElement {
  const { menu, onRunAction } = props;
  const pickTestId = menu.canChangePlane ? 'sketch-plane-change' : 'sketch-anywhere-pick-plane';
  const pickLabel = menu.canChangePlane ? 'Change…' : 'Pick plane…';

  return (
    <div
      ref={props.menuRef}
      className="rail-flyout__menu sketch-plane-flyout"
      role="menu"
      aria-label="Sketch plane"
      data-testid="sketch-plane-flyout"
      style={{ left: props.pos.left, top: props.pos.top }}
      onKeyDown={(e) => {
        handleMenuKeyDown(e, props.focusableButtons, props.onClose);
      }}
    >
      <div className="sketch-plane-flyout__hd" data-testid="sketch-plane-flyout-header">
        Sketch plane · <strong>{menu.fullLabel}</strong>
      </div>
      <button
        type="button"
        role="menuitem"
        className={`rail-flyout__item${menu.activeKind === 'auto' ? ' rail-flyout__item--on' : ''}`}
        data-testid="sketch-plane-auto"
        data-tooltip="Switch to Auto plane (tap any face or plane)"
        onClick={() => {
          onRunAction(menu.onChooseAuto);
        }}
      >
        <UiIcon name="lookAt" size={18} />
        <span>Auto (tap any face or plane)</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="rail-flyout__item"
        data-testid={pickTestId}
        data-tooltip="Pick or change sketch plane"
        onClick={() => {
          onRunAction(menu.onPickOrChangePlane);
        }}
      >
        <UiIcon name="plane" size={18} />
        <span>{pickLabel}</span>
      </button>
      <QuickPlanesRow
        activeKind={menu.activeKind}
        onChooseQuickPlane={menu.onChooseQuickPlane}
        onRunAction={onRunAction}
      />
      {menu.onChoose3DSketch ? (
        <button
          type="button"
          role="menuitem"
          className={`rail-flyout__item${menu.activeKind === '3d' ? ' rail-flyout__item--on' : ''}`}
          data-testid="sketch-plane-3d"
          data-tooltip="Draw lines, arcs, and splines freely in 3D space"
          onClick={() => {
            onRunAction(menu.onChoose3DSketch);
          }}
        >
          <UiIcon name="cube" size={18} />
          <span>3D Sketch</span>
        </button>
      ) : null}
      <ActivePlaneActions menu={menu} onRunAction={onRunAction} />
    </div>
  );
}

/** Left-rail Plane icon showing the active plane short label and opening a compact plane flyout. */
export function SketchPlaneFlyout(props: SketchPlaneFlyoutProps): ReactElement {
  const { menu, onButtonHint } = props;
  const fly = usePlaneFlyoutState(onButtonHint);
  const tooltip = `Sketch plane · ${menu.fullLabel}`;

  const showHint = (): void => {
    onButtonHint?.(tooltip);
  };
  const hideHint = (): void => {
    onButtonHint?.(null);
  };

  return (
    <div className="rb-slot" ref={fly.rootRef}>
      <button
        ref={fly.triggerRef}
        type="button"
        className={`rb${fly.open ? ' rb--active' : ''}`}
        data-testid="rail-sketch-plane"
        data-plane-label={menu.fullLabel}
        data-plane-kind={menu.activeKind}
        data-tooltip={tooltip}
        aria-label={`Sketch plane: ${menu.fullLabel}`}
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
        <UiIcon name="plane" size={22} />
        <span>{menu.shortLabel}</span>
        <i className="rb__flyout-corner" aria-hidden="true" />
      </button>
      {fly.open ? (
        <SketchPlaneFlyoutMenu
          menu={menu}
          menuRef={fly.menuRef}
          pos={fly.pos}
          focusableButtons={fly.focusableButtons}
          onRunAction={fly.runAction}
          onClose={fly.closeMenu}
        />
      ) : null}
    </div>
  );
}
