import { useLayoutEffect, useRef, type RefObject } from 'react';
import { anchorMenuBesideControl } from '../shell/anchorMenu';

export const SNAP_ANCHOR_EVENT = '3da-snap-anchor';

function readSnapButton(shell: HTMLElement): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} | null {
  const style = getComputedStyle(shell);
  const x = Number.parseFloat(style.getPropertyValue('--snap-btn-x'));
  const y = Number.parseFloat(style.getPropertyValue('--snap-btn-y'));
  const width = Number.parseFloat(style.getPropertyValue('--snap-btn-w'));
  const height = Number.parseFloat(style.getPropertyValue('--snap-btn-h'));
  if (![x, y, width, height].every(Number.isFinite)) return null;
  return { x, y, width, height };
}

function positionSnapMenu(menu: HTMLElement, shell: HTMLElement): void {
  const button = readSnapButton(shell);
  if (!button) return;
  const scale = Number.parseFloat(getComputedStyle(shell).getPropertyValue('--shell-scale')) || 1;
  const pos = anchorMenuBesideControl(
    button,
    { width: menu.offsetWidth * scale, height: menu.offsetHeight * scale },
    { width: shell.clientWidth, height: shell.clientHeight },
  );
  menu.style.left = `${String(pos.x)}px`;
  menu.style.top = `${String(pos.y)}px`;
  menu.style.right = 'auto';
}

/** Publishes the Snap button box on the shell while the menu is open. */
export function useSnapButtonAnchor(open: boolean): RefObject<HTMLButtonElement | null> {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = ref.current;
    if (!button || !open) return;
    const shell = button.closest('[data-testid="app-shell"]');
    if (!(shell instanceof HTMLElement)) return;
    const publish = (): void => {
      const buttonRect = button.getBoundingClientRect();
      const shellRect = shell.getBoundingClientRect();
      shell.style.setProperty('--snap-btn-x', String(buttonRect.left - shellRect.left));
      shell.style.setProperty('--snap-btn-y', String(buttonRect.top - shellRect.top));
      shell.style.setProperty('--snap-btn-w', String(buttonRect.width));
      shell.style.setProperty('--snap-btn-h', String(buttonRect.height));
      shell.dispatchEvent(new Event(SNAP_ANCHOR_EVENT));
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(shell);
    return () => {
      observer.disconnect();
      shell.style.removeProperty('--snap-btn-x');
      shell.style.removeProperty('--snap-btn-y');
      shell.style.removeProperty('--snap-btn-w');
      shell.style.removeProperty('--snap-btn-h');
    };
  }, [open]);
  return ref;
}

/** Moves the Snap menu beside the published button box, before paint and on resize. */
export function useAnchoredSnapMenu(menuRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const shell = menu.closest('[data-testid="app-shell"]');
    if (!(shell instanceof HTMLElement)) return;
    const place = (): void => {
      positionSnapMenu(menu, shell);
    };
    place();
    shell.addEventListener(SNAP_ANCHOR_EVENT, place);
    return () => {
      shell.removeEventListener(SNAP_ANCHOR_EVENT, place);
    };
  }, [menuRef]);
}
