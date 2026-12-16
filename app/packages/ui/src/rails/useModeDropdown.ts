import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  MODE_OPTIONS,
  isEditableTarget,
  modeForShortcut,
  nextEnabledIndex,
  type ModeId,
  type ModeOption,
} from './modeDropdownModel';

export type ModeDropdownDeps = {
  readonly uiMode: ModeId;
  readonly modes?: readonly ModeOption[] | undefined;
  readonly onSelectMode?: ((id: ModeId) => void) | undefined;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function useGlobalModeShortcuts(modes: readonly ModeOption[], choose: (id: ModeId) => void): void {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (isEditableTarget(e.target)) return;
      const id = modeForShortcut(e, modes);
      if (!id) return;
      e.preventDefault();
      choose(id);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [choose, modes]);
}

function useOutsideClose(
  open: boolean,
  highlight: number,
  rootRef: { readonly current: HTMLElement | null },
  itemRefs: { readonly current: (HTMLButtonElement | null)[] },
  setOpen: (open: boolean) => void,
): void {
  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[highlight]?.focus();
    const onDown = (e: PointerEvent): void => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, highlight, rootRef, itemRefs, setOpen]);
}

function menuKeyAction(
  key: string,
  modes: readonly ModeOption[],
  setHi: (fn: (h: number) => number) => void,
  close: (refocus: boolean) => void,
): (() => void) | null {
  const last = modes.length - 1;
  switch (key) {
    case 'ArrowDown':
      return () => {
        setHi((h) => nextEnabledIndex(modes, h, 1));
      };
    case 'ArrowUp':
      return () => {
        setHi((h) => nextEnabledIndex(modes, h, -1));
      };
    case 'Home':
      return () => {
        setHi(() => nextEnabledIndex(modes, last, 1));
      };
    case 'End':
      return () => {
        setHi(() => nextEnabledIndex(modes, 0, -1));
      };
    case 'Escape':
      return () => {
        close(true);
      };
    case 'Tab':
      return () => {
        close(false);
      };
    default:
      return null;
  }
}

/** State, focus and keyboard handling for the left-rail Mode drop-down. */
export function useModeDropdown(deps: ModeDropdownDeps) {
  const { uiMode, onSelectMode, onSelectModeSketch, onSelectModePart, onButtonHint } = deps;
  const modes = deps.modes && deps.modes.length > 0 ? deps.modes : MODE_OPTIONS;
  const [open, setOpen] = useState(false);
  const [highlight, setHi] = useState(0);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = useCallback(
    (id: ModeId) => {
      setOpen(false);
      onButtonHint?.(null);
      if (id === uiMode) return;
      if (onSelectMode) onSelectMode(id);
      else if (id === 'sketch' || id === 'draw') onSelectModeSketch();
      else if (id === 'part') onSelectModePart();
    },
    [onButtonHint, onSelectMode, onSelectModePart, onSelectModeSketch, uiMode],
  );

  const openMenu = useCallback(() => {
    setHi(
      Math.max(
        0,
        modes.findIndex((o) => o.id === uiMode),
      ),
    );
    const r = triggerRef.current?.getBoundingClientRect();
    if (r) setPos({ left: r.left, top: r.bottom + 4 });
    setOpen(true);
  }, [modes, uiMode]);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  useGlobalModeShortcuts(modes, choose);
  useOutsideClose(open, highlight, rootRef, itemRefs, setOpen);

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu();
    }
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const run = menuKeyAction(e.key, modes, setHi, close);
    if (!run) return;
    if (e.key !== 'Tab') e.preventDefault();
    e.stopPropagation();
    run();
  };

  const toggle = (): void => {
    if (open) close(false);
    else openMenu();
  };

  return {
    open,
    modes,
    highlight,
    pos,
    rootRef,
    triggerRef,
    itemRefs,
    choose,
    toggle,
    onTriggerKey,
    onMenuKey,
  };
}
